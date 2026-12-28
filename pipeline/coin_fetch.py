"""업비트 공개 시세(키 불필요)에서 원화마켓 거래대금 상위 코인의 일봉을 data/coin_raw.json 에 모은다.

일봉 600개는 처음 보는 코인만 받는다. 그 뒤로는 시세 요청 두세 번으로 전 코인의 오늘 봉을 고치고, 날이 바뀌면 빠진 며칠만 더 받는다(2026-12-28).

사용: python coin_fetch.py
"""
import json
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

BASE = Path(__file__).parent
RAW = BASE / "data" / "coin_raw.json"
API = "https://api.upbit.com/v1"
HEAD = {"User-Agent": "legend-picks/1.0", "Accept": "application/json"}
TOP_N = 100           # 거래대금 상위 몇 개를 평가할지
DAYS = 600            # 일봉 몇 개(약 20개월)
MIN_DAYS = 260        # 200일선 등을 계산하려면 최소 이만큼의 이력이 필요
STABLE = {"KRW-USDT", "KRW-USDC", "KRW-USD1", "KRW-DAI"}   # 가격이 고정이라 매매이론 대상이 아님


def get(path, **params):
    for attempt in range(6):
        r = requests.get(f"{API}/{path}", params=params, headers=HEAD, timeout=20)
        if r.status_code == 429:           # 요청 제한: 잠깐 쉬고 다시
            time.sleep(0.6 * (attempt + 1))
            continue
        r.raise_for_status()
        return r.json()
    raise RuntimeError("업비트 요청 제한이 계속됩니다")


def candles(market, days=DAYS):
    """일봉 days 개 (오래된 것 → 최신). 마지막 1개는 아직 진행 중인 오늘 봉이다."""
    out, to = [], None
    while len(out) < days:
        n = min(200, days - len(out))
        part = get("candles/days", market=market, count=n, **({"to": to} if to else {}))
        out.extend(part)
        time.sleep(0.13)
        if len(part) < n:
            break
        to = part[-1]["candle_date_time_utc"] + "Z"      # 가장 오래된 봉 이전부터 이어서
    return [[c["candle_date_time_kst"][:10], c["opening_price"], c["high_price"], c["low_price"], c["trade_price"],
             c["candle_acc_trade_price"]] for c in out[::-1]]


def today_bar(t, day):
    """시세 응답에 들어 있는 오늘 봉(업비트 하루는 한국시간 아침 9시에 시작)."""
    return [day, t["opening_price"], t["high_price"], t["low_price"], t["trade_price"], t["acc_trade_price"]]


def main():
    RAW.parent.mkdir(exist_ok=True)
    markets = [m for m in get("market/all", isDetails="false") if m["market"].startswith("KRW-") and m["market"] not in STABLE]
    names = {m["market"]: m["korean_name"] for m in markets}
    ids = list(names)
    ticks = []
    for i in range(0, len(ids), 80):
        ticks += get("ticker", markets=",".join(ids[i:i + 80]))
        time.sleep(0.13)
    ticks.sort(key=lambda t: -t["acc_trade_price_24h"])
    pick = ticks[:TOP_N * 2]     # 이력이 짧은 신규 상장은 빠지므로 여유를 둔다(+10이던 것을 2026-11-06 신규 상장 24개로 46개만 남아 넓힘)

    try:
        old = json.loads(RAW.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        old = {}
    kept, young = old.get("coins", {}), old.get("young", {})      # young: 이력이 짧아 빠진 코인과 다시 볼 날짜
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    out, skipped, asked = {}, [], 0
    for t in pick:
        if len(out) >= TOP_N:
            break
        mk = t["market"]
        if young.get(mk, "") > day:
            skipped.append(mk)
            continue
        try:
            cs = kept.get(mk, {}).get("candles") or []
            miss = (datetime.strptime(day, "%Y-%m-%d") - datetime.strptime(cs[-1][0], "%Y-%m-%d")).days if cs else 999
            if miss > 150:
                cs, asked = candles(mk), asked + 1
            elif miss > 0:                                       # 날이 바뀌었다: 어제 봉의 확정값부터 다시
                part, asked = candles(mk, miss + 2), asked + 1
                cs = [c for c in cs if c[0] < part[0][0]] + part
            if cs[-1][0] == day and t["trade_date"] == day.replace("-", ""):
                cs = cs[:-1] + [today_bar(t, day)]
            cs = cs[-DAYS:]
        except Exception as e:
            skipped.append(f"{mk}({type(e).__name__})")
            continue
        if len(cs) < MIN_DAYS:
            skipped.append(f"{mk}(이력 {len(cs)}일)")
            young[mk] = (datetime.now(timezone.utc) + timedelta(days=min(30, MIN_DAYS - len(cs)))).strftime("%Y-%m-%d")
            continue
        out[mk] = {"market": mk, "name": names[mk], "price": t["trade_price"], "change24": t["signed_change_rate"],
                   "value24": t["acc_trade_price_24h"], "candles": cs}

    print(f"정상 {len(out)}/{TOP_N}, 제외 {len(skipped)}개, 일봉 요청 {asked}종목")
    if len(out) < 0.8 * TOP_N:
        print("코인 데이터가 너무 부족합니다. 저장하지 않고 중단합니다.")
        sys.exit(1)
    RAW.write_text(json.dumps({"fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "coins": out, "young": young},
                              ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"저장 {len(out)}개")


if __name__ == "__main__":
    main()
