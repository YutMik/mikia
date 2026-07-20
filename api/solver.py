"""MIKIA 週次最適化MIPのPython実装（PuLP + CBC）。

フロントエンドの src/solvers/mipModel.ts と同一のモデル。
入力（instance / ctx）と出力（solution）のJSON形状もTS側と揃えている。
"""

from __future__ import annotations

import pulp


def solve_week(instance: dict, ctx: dict) -> dict:
    sites = instance["sites"]
    factories = instance["factories"]
    retailers = instance["retailers"]
    raw_cost = instance["rawCost"]
    truck_cost = instance["truckCost"]
    alpha = instance["alpha"]
    hold = instance["holdCost"]
    q = instance["truckCap"]
    price = instance["price"]
    rho = instance["shortagePenalty"]

    inv0 = ctx["inv0"]
    demand = ctx["demand"]
    inv_cap = ctx["invCap"]

    prob = pulp.LpProblem("mikia_week", pulp.LpMaximize)

    x = {
        (s["id"], f["id"]): pulp.LpVariable(f"x_{s['id']}_{f['id']}", lowBound=0)
        for s in sites
        for f in factories
    }
    y = {
        (f["id"], r["id"]): pulp.LpVariable(f"y_{f['id']}_{r['id']}", lowBound=0)
        for f in factories
        for r in retailers
    }
    z = {
        (f["id"], r["id"]): pulp.LpVariable(
            f"z_{f['id']}_{r['id']}", lowBound=0, cat=pulp.LpInteger
        )
        for f in factories
        for r in retailers
    }
    u = {r["id"]: pulp.LpVariable(f"u_{r['id']}", lowBound=0) for r in retailers}
    inv = {
        f["id"]: pulp.LpVariable(f"inv_{f['id']}", lowBound=0, upBound=inv_cap[f["id"]])
        for f in factories
    }
    prod = {
        f["id"]: pulp.LpVariable(f"prod_{f['id']}", lowBound=0, upBound=f["capacity"])
        for f in factories
    }

    # 目的関数（利益最大化）。売上の定数項 p·ΣD は最後に足し戻す
    prob += (
        -pulp.lpSum(
            (s["harvestCost"] + raw_cost[s["id"]][f["id"]]) * x[(s["id"], f["id"])]
            for s in sites
            for f in factories
        )
        - pulp.lpSum(f["prodCost"] * prod[f["id"]] for f in factories)
        - pulp.lpSum(
            truck_cost[f["id"]][r["id"]] * z[(f["id"], r["id"])]
            for f in factories
            for r in retailers
        )
        - pulp.lpSum(hold * inv[f["id"]] for f in factories)
        - pulp.lpSum((price + rho) * u[r["id"]] for r in retailers)
    )

    # (供給) Σ_f x ≤ H_s
    for s in sites:
        prob += (
            pulp.lpSum(x[(s["id"], f["id"])] for f in factories) <= s["supply"],
            f"supply_{s['id']}",
        )
    for f in factories:
        fid = f["id"]
        # (生産定義) Σ_s x = α·prod
        prob += (
            pulp.lpSum(x[(s["id"], fid)] for s in sites) == alpha * prod[fid],
            f"proddef_{fid}",
        )
        # (在庫収支) inv = inv0 + prod − Σ_r y
        prob += (
            inv[fid]
            == inv0[fid] + prod[fid] - pulp.lpSum(y[(fid, r["id"])] for r in retailers),
            f"invdef_{fid}",
        )
        # (積載) y ≤ Q·z
        for r in retailers:
            prob += y[(fid, r["id"])] <= q * z[(fid, r["id"])], f"load_{fid}_{r['id']}"
    # (需要) Σ_f y + u = D_r
    for r in retailers:
        rid = r["id"]
        prob += (
            pulp.lpSum(y[(f["id"], rid)] for f in factories) + u[rid] == demand[rid],
            f"demand_{rid}",
        )

    status = prob.solve(pulp.PULP_CBC_CMD(msg=False, timeLimit=10))
    if pulp.LpStatus[status] not in ("Optimal", "Feasible"):
        raise ValueError(f"solver status: {pulp.LpStatus[status]}")

    def val(v: pulp.LpVariable) -> float:
        raw = v.value() or 0.0
        r = round(raw)
        return float(r) if abs(raw - r) < 1e-6 else raw

    solution = {
        "x": {s["id"]: {f["id"]: val(x[(s["id"], f["id"])]) for f in factories} for s in sites},
        "y": {f["id"]: {r["id"]: val(y[(f["id"], r["id"])]) for r in retailers} for f in factories},
        "z": {
            f["id"]: {r["id"]: int(round(z[(f["id"], r["id"])].value() or 0)) for r in retailers}
            for f in factories
        },
    }
    total_demand = sum(demand[r["id"]] for r in retailers)
    profit = round(pulp.value(prob.objective) + price * total_demand)
    return {
        "solution": solution,
        "profit": profit,
        "status": "optimal" if pulp.LpStatus[status] == "Optimal" else "feasible",
    }
