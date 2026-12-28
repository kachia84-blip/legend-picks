"""화면으로 보내는 자료를 줄여 담는다(2026-12-28: 종목을 280개에서 900개로 늘리면서 첫 화면 용량을 지키려고).

거장 25명의 목록에 되풀이되던 값(지금보다 몇 %, 손익비, 투표 결과)은 빼고 화면에서 다시 계산한다. app.js 의 '자료 풀기'와 한 쌍이다.
다시 계산한 값이 원래 값과 다르면 그 항목만 따로 적어 보내므로 화면의 숫자는 달라지지 않는다.
"""
from collections import Counter

C64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"
TONES = ["strong", "buy", "wait", "hold", "pass"]
STATUS = ["buy", "near", "wait", "late", "sell"]
MISSING = "·없음"


def chart(v):
    """그래프 점 하나를 두 글자(4096단계)로."""
    lo, hi = min(v), max(v)
    q = [round((x - lo) / ((hi - lo) or 1) * 4095) for x in v]
    return [lo, hi, "".join(C64[n >> 6] + C64[n & 63] for n in q)]


def table(rows):
    """키가 같은 것끼리 묶어 키 이름은 한 번만 적는다."""
    groups = {}
    for t, r in rows.items():
        groups.setdefault(tuple(r), []).append([t, *r.values()])
    return [{"k": list(k), "r": v} for k, v in groups.items()]


def derive(price, buy, sell, stop, atr, coin):
    entry = buy if coin else min(price, buy)
    out = {"price": price, "fair": sell, "entry": entry, "stop_pct": 1 - stop / entry if entry else 0,
           "upside": sell / entry - 1 if entry else 0, "rr": (sell - entry) / (entry - stop) if entry != stop else 0,
           "to_buy": buy / price - 1, "to_sell": sell / price - 1}
    if coin:
        out.update({"atr": atr, "atr_pct": (atr or 0) / price})
    return out


def close(a, b):
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        return abs(a - b) <= max(0.0006, 0.004 * abs(a))
    return a == b


def pack(D):
    order = list(D["stocks"])
    ix = {t: i for i, t in enumerate(order)}
    atr = {}
    for v in D["investors"]:
        for s in v["stocks"]:
            L = s["levels"]
            if L and L.get("atr") is not None:
                atr.setdefault(s["t"], Counter())[L["atr"]] += 1
    atr = {t: c.most_common(1)[0][0] for t, c in atr.items()}
    invs = []
    for v in D["investors"]:
        rest = []
        for s in v["stocks"]:
            L, p = s["levels"], D["stocks"][s["t"]]["price"]
            if L:
                d = derive(p, L["buy"], L["sell"], L["stop"], atr.get(s["t"]), L.get("kind") == "coin")
                rest.append({k: x for k, x in L.items() if k not in ("buy", "sell", "stop", "status") and not (k in d and close(x, d[k]))})
            else:
                rest.append(None)
        cnt = Counter((k, x) for r in rest if r for k, x in r.items())
        base = {k: x for (k, x), n in reversed(cnt.most_common()) if n > len(rest) * 0.3}
        rows = []
        for s, r in zip(v["stocks"], rest):
            L = s["levels"]
            row = [ix[s["t"]], s["score"], s["quality"], TONES.index(s["tone"])]
            if L:
                x = {k: y for k, y in r.items() if base.get(k, MISSING) != y}
                d = derive(D["stocks"][s["t"]]["price"], L["buy"], L["sell"], L["stop"], atr.get(s["t"]), L.get("kind") == "coin")
                for k in base:                                  # 기본값이 이 종목에는 맞지 않는 때
                    if k not in r and k not in x:
                        x[k] = L[k] if k in L else None
                row += [L["buy"], L["sell"], L["stop"], STATUS.index(L["status"]), *([x] if x else [])]
            extra = [s["verdict"], s["rank"]] if v.get("consensus") else None
            rows.append([row, *extra] if extra else row)
        invs.append({**{k: x for k, x in v.items() if k != "stocks"}, "base": base, "rows": rows})
    dps = {t: s["dps"] for t, s in D["stocks"].items() if s.get("dps")}
    out = {**D, "investors": invs, "stocks": table({t: {k: x for k, x in s.items() if k != "dps"} for t, s in D["stocks"].items()}),
           "dps": table(dps), "px": table(D["px"]), "charts": {t: chart(v) for t, v in D["charts"].items()}, "atr": atr}
    return out
