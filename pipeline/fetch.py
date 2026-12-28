"""종목 자료를 모아 data/raw.json 에 둔다. 매시간 전부 새로 받지 않는다(2026-12-28).

- 재무·배당·5년 주가(무거움): 종목마다 약 한 달(23~37일)에 한 번. 날짜를 흩어 놓아 하루 스무 종목 남짓씩 조금만 받는다.
- 현재 값: 장이 열려 있거나 막 닫힌 시장만, 전 종목을 한꺼번에 받아 저장해 둔 일봉 끝에 이어 붙인다.
- 주식 분할로 지난 값이 달라진 종목은 그 종목만 전부 다시 받는다.
사용: python fetch.py          (평소)
      python fetch.py --all    (전부 다시 받기)
GitHub 서버에는 지난 자료가 남지 않으므로 PC가 하루 한 번(종목이 늘면 바로) 올려 두는 state.json.gz 에서 이어받는다.
"""
import gzip
import json
import math
import os
import sys
import time
import warnings
import zlib
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, time as clock, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import yfinance as yf
from yfinance.exceptions import YFRateLimitError

from pxstats import price_stats

warnings.filterwarnings("ignore")

BASE = Path(__file__).parent
RAW = BASE / "data" / "raw.json"
META = BASE / "data" / "meta.json"
COIN = BASE / "data" / "coin_raw.json"
STATE = BASE / "state.json.gz"           # 배포 저장소의 pipeline/ 에 함께 올라간다
CLOUD = bool(os.environ.get("DEPLOY_DIR"))
FULL_PER_RUN = 12                        # 한 번에 재무를 새로 받는 종목 수의 상한
NEW_PER_RUN = 120                        # 목록에 새로 넣은 종목은 이만큼씩 채운다(한꺼번에 받으면 야후가 막는다)
HOURS = {"us": ("America/New_York", clock(9, 30), clock(16, 0)), "kr": ("Asia/Seoul", clock(9, 0), clock(15, 30))}

ROWS = {
    "revenue": ["Total Revenue", "Operating Revenue"],
    "gross_profit": ["Gross Profit"],
    "op_income": ["Operating Income", "Total Operating Income As Reported"],
    "net_income": ["Net Income Common Stockholders", "Net Income"],
    "equity": ["Stockholders Equity", "Common Stock Equity", "Total Equity Gross Minority Interest"],
    "debt": ["Total Debt"],
    "fcf": ["Free Cash Flow"],
    "ocf": ["Operating Cash Flow"],
    "capex": ["Capital Expenditure"],
    "current_assets": ["Current Assets"],
    "current_liabilities": ["Current Liabilities"],
    "cash": ["Cash Cash Equivalents And Short Term Investments", "Cash And Cash Equivalents"],
    "rnd": ["Research And Development"],
    "dividends": ["Cash Dividends Paid", "Common Stock Dividend Paid"],
    "interest": ["Interest Expense", "Interest Expense Non Operating"],
}
SOURCE = {"revenue": "inc", "gross_profit": "inc", "op_income": "inc", "net_income": "inc",
          "equity": "bs", "debt": "bs", "fcf": "cf", "ocf": "cf", "capex": "cf",
          "current_assets": "bs", "current_liabilities": "bs", "cash": "bs", "rnd": "inc", "dividends": "cf", "interest": "inc"}
SCHEMA = 9  # 수집 항목이 늘면 올려서 기존 데이터를 다시 받게 한다


def num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def pick(df, names, col):
    if df is None or df.empty:
        return None
    for n in names:
        if n in df.index and col in df.columns:
            v = num(df.at[n, col])
            if v is not None:
                return v
    return None


def bar(d, o, h, l, c, v):
    r = lambda x: round(float(x), 4 if x < 100 else 2)
    return [d.strftime("%Y-%m-%d"), r(o), r(h), r(l), r(c), round(float(c) * float(v))]


def with_stats(rec):
    """저장된 종가로 주간 통계와 5년 그래프를 다시 계산한다."""
    rec["px"], rec["spark"] = None, None
    if rec.get("candles"):
        week = [c[4] for c in rec["candles"]][::-1][::5][::-1]
        week = (rec.get("old") or []) + week
        rec["px"] = price_stats(week)
        if rec["px"]:
            rec["spark"] = [round(x) if week[-1] >= 1000 else round(x, 2) for x in week[::-1][::2][::-1]]
    return rec


def fetch_one(ticker, name, market):
    k = yf.Ticker(ticker)
    info = {}
    try:
        info = k.info or {}
    except YFRateLimitError:
        raise
    except Exception:
        pass
    stmts = {"inc": k.income_stmt, "bs": k.balance_sheet, "cf": k.cashflow}
    cols = set()
    for df in stmts.values():
        if df is not None and not df.empty:
            cols |= set(df.columns)
    years = []
    for col in sorted(cols):
        row = {"year": col.year}
        for key, names in ROWS.items():
            row[key] = pick(stmts[SOURCE[key]], names, col)
        years.append(row)
    years = [y for y in years if y["net_income"] is not None or y["equity"] is not None]
    old, candles = [], None
    try:
        hist = k.history(period="5y", interval="1d", auto_adjust=False).dropna(subset=["Open", "High", "Low", "Close"])
        vol = hist["Volume"].fillna(0).tolist()
        bars = [bar(d, o, h, l, c, v) for d, o, h, l, c, v in zip(hist.index, hist["Open"], hist["High"], hist["Low"], hist["Close"], vol)]
        candles = bars[-520:]
        old = [b[4] for b in bars[:-520]][::-1][4::5][::-1]     # 일봉보다 앞선 때는 5거래일 간격 종가만 둔다
    except Exception:
        pass
    dps = None
    try:
        # 주당 배당 전체 이력(분할 반영): 연도별 합계로 '연속 증가 N년'을 계산하는 데 쓴다
        ds = k.dividends
        if ds is not None and len(ds):
            by, now = {}, datetime.now(timezone.utc)
            ttm = 0.0
            for d, v in ds.items():
                by[d.year] = by.get(d.year, 0.0) + float(v)
                if (now - d.to_pydatetime()).days <= 365:
                    ttm += float(v)
            keep = sorted(by)[-32:]
            dps = {"by_year": {str(y): round(by[y], 4) for y in keep}, "ttm": round(ttm, 4), "last": ds.index[-1].strftime("%Y-%m-%d"),
                   # 최근 약 3년의 배당락일·금액: 지급 주기·월별 달력·다음 배당 예상에 쓴다
                   "dates": [[d.strftime("%Y-%m-%d"), round(float(v), 4)] for d, v in list(ds.items())[-14:]
                             if (now - d.to_pydatetime()).days <= 1200]}
    except Exception:
        pass
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    return with_stats({
        "dps": dps, "old": old, "candles": candles,
        "ticker": ticker,
        "name": name,
        "market": market,
        "sector": info.get("sector"),
        "industry": info.get("industry"),
        "currency": info.get("currency"),
        "fin_currency": info.get("financialCurrency"),
        "price": num(info.get("currentPrice") or info.get("regularMarketPrice")),
        "market_cap": num(info.get("marketCap")),
        "shares": num(info.get("sharesOutstanding")),
        "week52_high": num(info.get("fiftyTwoWeekHigh")),
        "week52_low": num(info.get("fiftyTwoWeekLow")),
        "years": years,
        "schema": SCHEMA,
        "fetched_at": now, "full_at": now,
    })


def last_move(market, now):
    """이 시장의 값이 마지막으로 움직였을 때. 열려 있으면 지금, 아니면 가장 최근 장 마감 20분 뒤(늦게 들어오는 종가까지)."""
    tz, op, cl = HOURS[market]
    t = now.astimezone(ZoneInfo(tz))
    end = lambda day: datetime.combine(day, cl, ZoneInfo(tz)) + timedelta(minutes=20)
    if t.weekday() < 5 and datetime.combine(t.date(), op, ZoneInfo(tz)) <= t <= end(t.date()):
        return now
    day = t.date() if t > end(t.date()) else t.date() - timedelta(days=1)
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    return end(day)


def download(tickers, period):
    """여러 종목의 일봉을 한꺼번에. 야후가 첫 요청을 막는 일이 잦아, 못 받은 종목은 쉬었다가 두 번까지 다시 묻는다."""
    out, left = {}, list(tickers)
    for pause in (0, 6, 20):
        time.sleep(pause)
        d = yf.download(left, period=period, interval="1d", auto_adjust=False, group_by="ticker", threads=4, progress=False)
        for t in left:
            if t in d.columns.get_level_values(0):
                x = d[t].dropna(subset=["Open", "High", "Low", "Close"])
                if len(x):
                    out[t] = [bar(*z) for z in zip(x.index, x["Open"], x["High"], x["Low"], x["Close"], x["Volume"].fillna(0))]
        left = [t for t in left if t not in out]
        if len(left) <= 0.05 * len(tickers):
            break
    return out


def add_prices(recs):
    """전 종목의 최근 일봉을 한꺼번에 받아 이어 붙인다. (붙인 수, 전부 다시 받아야 할 종목)"""
    recs = [r for r in recs if r.get("candles")]
    if not recs:
        return 0, []
    gap = (datetime.now(timezone.utc).date() - datetime.strptime(min(r["candles"][-1][0] for r in recs), "%Y-%m-%d").date()).days
    period = "5d" if gap <= 4 else "1mo" if gap <= 25 else "3mo" if gap <= 80 else "1y"
    done, redo = 0, []
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for i in range(0, len(recs), 200):
        part = recs[i:i + 200]
        d = download([r["ticker"] for r in part], period)
        for r in part:
            new = d.get(r["ticker"])
            if not new:
                continue
            have = {c[0]: c for c in r["candles"]}
            same = [(have[b[0]][4], b[4]) for b in new if b[0] in have and b[0] != r["candles"][-1][0]]   # 마지막 봉은 장중 값일 수 있어 빼고 견준다
            if not same or any(abs(p / q - 1) > 0.02 for p, q in same if q):
                redo.append(r["ticker"])
                continue
            r["candles"] = ([c for c in r["candles"] if c[0] < new[0][0]] + new)[-560:]
            price = new[-1][4]
            if r.get("market_cap") and r.get("price"):
                r["market_cap"] *= price / r["price"]
            r["price"], r["fetched_at"] = price, now
            year = r["candles"][-252:]
            r["week52_high"], r["week52_low"] = max(c[2] for c in year), min(c[3] for c in year)
            with_stats(r)
            done += 1
    return done, redo


def load():
    """(종목 자료, 기록) — PC는 data/ 에서, 비어 있으면(GitHub 서버) state.json.gz 에서 잇는다."""
    if RAW.exists():
        return json.loads(RAW.read_text(encoding="utf-8")), json.loads(META.read_text(encoding="utf-8")) if META.exists() else {}
    if STATE.exists():
        s = json.loads(gzip.decompress(STATE.read_bytes()))
        if s.get("coins") and not COIN.exists():
            COIN.write_text(json.dumps(s["coins"], ensure_ascii=False), encoding="utf-8")
        return s["raw"], s["meta"]
    return {}, {}


def save_state():
    """GitHub 서버가 이어받을 수 있게 지금 자료를 한 파일로 묶는다(하루 한 번, 종목 수가 달라지면 바로)."""
    meta = json.loads(META.read_text(encoding="utf-8"))
    meta["state"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    raw = json.loads(RAW.read_text(encoding="utf-8"))
    meta["state_n"] = len(raw)
    META.write_text(json.dumps(meta), encoding="utf-8")
    coins = json.loads(COIN.read_text(encoding="utf-8")) if COIN.exists() else None
    blob = json.dumps({"meta": meta, "raw": raw, "coins": coins}, ensure_ascii=False, separators=(",", ":"))
    STATE.write_bytes(gzip.compress(blob.encode("utf-8"), 9, mtime=0))


def main():
    uni = json.loads((BASE / "universe.json").read_text(encoding="utf-8"))
    RAW.parent.mkdir(exist_ok=True)
    raw, meta = load()
    want = {t: (t, n, m) for m in ("us", "kr") for t, n in uni[m]}
    raw = {t: r for t, r in raw.items() if t in want}
    for t, r in raw.items():
        r["name"] = want[t][1]
    now, t0 = datetime.now(timezone.utc), time.time()
    age = lambda iso: (now - datetime.fromisoformat(iso)).total_seconds() / 86400

    # ① 현재 값: 마지막으로 받은 뒤 값이 움직인 시장만
    redo = []
    for m in ("us", "kr"):
        recs = [r for r in raw.values() if r["market"] == m]
        if not recs or (meta.get(m) and datetime.fromisoformat(meta[m]) >= last_move(m, now)):
            continue
        done, bad = add_prices(recs)
        print(f"{m} 값 {done}/{len(recs)}개, 다시 받을 것 {len(bad)}개")
        if done + len(bad) < 0.8 * len(recs):
            print(f"데이터가 너무 부족합니다({done}/{len(recs)}). 저장하지 않고 중단합니다.")
            sys.exit(1)
        redo += bad
        meta[m] = now.isoformat(timespec="seconds")

    # ② 재무·5년 주가: 처음 보는 종목, 분할된 종목, 한 달 지난 종목. GitHub 서버는 PC가 사흘 넘게 쉬었을 때만 대신한다
    wait = {t: d for t, d in meta.get("wait", {}).items() if d > now.isoformat()}      # 못 받았거나 쓸 수 없는 종목과 다시 볼 날
    host = not CLOUD or not meta.get("state") or age(meta["state"]) > 3
    new = [t for t in want if t not in raw and t not in wait]                # 두 시장을 절반씩 채운다
    left = {m: [t for t in new if want[t][2] == m] for m in ("us", "kr")}
    new = (left["us"][:NEW_PER_RUN // 2] + left["kr"][:NEW_PER_RUN // 2] + left["us"][NEW_PER_RUN // 2:])[:NEW_PER_RUN]
    due = [t for t, r in raw.items() if r.get("schema") != SCHEMA or t not in wait and age(r["full_at"]) > 23 + zlib.crc32(t.encode()) % 15]
    due = sorted(due, key=lambda t: raw[t].get("full_at", ""))[:FULL_PER_RUN]
    todo = list(want) if "--all" in sys.argv else list(dict.fromkeys(redo + (new + due if host else [])))
    good = lambda r: len(r.get("years", [])) >= 3 and r.get("market_cap") and r.get("candles") and r.get("fin_currency") in (None, r.get("currency"))
    got, bad, blocked = 0, [], False
    with ThreadPoolExecutor(max_workers=3) as ex:
        for i in range(0, len(todo), 12):
            part = todo[i:i + 12]
            for pause in (0, 20):                    # 막히면 20초 쉬고 한 번만 더 묻는다
                time.sleep(pause)
                again = []
                for t, f in [(t, ex.submit(fetch_one, *want[t])) for t in part]:
                    try:
                        r = f.result()
                    except YFRateLimitError:
                        again.append(t)
                        continue
                    except Exception as e:
                        print(f"{t}: {type(e).__name__}: {e}")
                        r = {}
                    if good(r):
                        raw[t], got = r, got + 1
                    else:                            # 재무가 3년이 안 되거나 재무·거래 통화가 다르면 한 달 뒤에, 자료가 아예 비면 하루 뒤에 다시 본다
                        bad.append(t)
                        wait[t] = (now + timedelta(days=30 if r.get("market_cap") else 1)).isoformat(timespec="seconds")
                part = again
                if not part:
                    break
            if part:
                blocked = True
                print("야후 요청 제한: 나머지는 다음 시간에 받습니다")
                break
    meta["wait"] = wait
    print(f"{time.time() - t0:.0f}초, 재무 새로 {got}개, 못 쓰는 종목 {len(bad)}개 {bad[:12]}, 아직 안 채운 종목 {sum(1 for t in want if t not in raw and t not in wait)}개")
    # (2026-12-28) 서버가 종목이 적던 때의 자료로 화면을 덮어써 846개가 219개로 돌아간 일이 있어, PC가 마지막에 올린 수보다 적으면 멈춘다
    count = BASE / "count.txt"
    if CLOUD and count.exists() and len(raw) < 0.95 * int(count.read_text()):
        print(f"이어받은 종목이 적습니다({len(raw)}/{count.read_text()}). 지금 화면을 그대로 두고 중단합니다.")
        sys.exit(1)
    if len(raw) < 100:
        print(f"데이터가 너무 부족합니다({len(raw)}개). 저장하지 않고 중단합니다.")
        sys.exit(1)
    meta["checked"] = now.isoformat(timespec="seconds")
    RAW.write_text(json.dumps(raw, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    META.write_text(json.dumps(meta), encoding="utf-8")
    if CLOUD and host or not CLOUD and (not meta.get("state") or age(meta["state"]) > 1 or meta.get("state_n") != len(raw)):
        save_state()
    print(f"저장 {len(raw)}개")


if __name__ == "__main__":
    main()
