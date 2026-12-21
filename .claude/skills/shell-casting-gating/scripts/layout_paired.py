"""Step 4 - plate layout, gating system, weights / yield, choke, STEP output.

python3 layout_paired.py job.json [--no-step]

Arrangement ("paired across a runner", proven on the rocker-lever job):
  * horizontal parting Z=0, central sprue + horizontal ceramic-foam filter at the plate centre,
    cross runner along Y (stepped), branch runners along X (stepped) at every row line. All runners are tall-narrow
    rounded rectangles lying wholly in the DRAG (top flat at the parting, bottom corners radiused): no cope/drag step
    can form inside a runner. Every segment gets max(equivalent round area, Q_segment / v_max) so the velocity after the
    filter stays <= v_max (default 0.6 m/s); the filter outlets are sized the same way (always >= the choke area),
  * on every branch: castings below the runner (unrotated, feeding face +Y up) and above it (rotated 180 deg about Z,
    shifted in X by `shift` so their necks line up), one blind riser per neck pair sitting ON the runner (hot riser),
  * cold-metal well (vertical sump in the drag) at every runner end.
Writes <out>/layout.json, gating_only.step and layout_assembly.step (instanced: 1 casting part x N + gating body).
"""
import sys, json, math, argparse
import numpy as np
import castlib as C
from feeder_sim import cell_design, aux_yc
from OCP.BRepExtrema import BRepExtrema_DistShapeShape

ap = argparse.ArgumentParser(); ap.add_argument("job"); ap.add_argument("--no-step", action="store_true"); a = ap.parse_args()
cfg = C.load_config(a.job)
part = cfg["part"]; fd = cfg["feeding"]; L = cfg.get("layout", {}); PO = cfg.get("pouring", {})
rho_s, rho_l = part.get("rho_solid", 7.1), part.get("rho_liquid", 7.0)
PX, PY = cfg.get("plate", {}).get("x", 750.0), cfg.get("plate", {}).get("y", 650.0); MARGIN = cfg.get("plate", {}).get("margin", 30.0)
S = C.load_part(cfg); V_CAST = C.vol(S); (cx0, cy0, cz0), (cx1, cy1, cz1) = C.bbox(S)
F, fo, fp = C.fine_voxels(cfg); idx = np.argwhere(F); pts = fo + idx * fp
CXMIN, CYMIN, CZMIN = pts.min(0) - fp / 2; CXMAX, CYMAX, CZMAX = pts.max(0) + fp / 2
cd = cell_design(cfg); YR, SHIFT, R = cd["YR"], cd["shift"], cd["R"]
RZ0, RZ1 = fd["riser"]["z0"], fd["riser"]["z1"]
CAST_GAP, ROW_GAP, X_START = L.get("cast_gap", 15.0), L.get("row_gap", 19.0), L.get("x_start", 55.0)
X_SIDE = L.get("x_start_side", X_START)      # rows clear of the filter (|y| > 45) may start closer to the cross runner
AUX = fd.get("aux_risers", [])
B_ROOT, B_MIN = L.get("branch_root_d", 16.0), L.get("branch_min_d", 10.0)
C_ROOT, C_TIP = L.get("cross_root_d", 22.0), L.get("cross_tip_d", 16.0)
WELL = L.get("well", {"d": 10.0, "depth": 25.0})
RA, RR, VMAX = L.get("runner_aspect", 1.6), L.get("runner_corner_r", 2.5), L.get("v_max_m_s", 0.6)
RSIDE = L.get("runner_side", "drag")          # "drag" (top flat at the parting) or "cope" (bottom flat at the parting)
FLAT = bool(fd["riser"].get("flat_bottom"))
def RUN(p0, p1, sc): return C.drag_runner(p0, p1, sc, 0.0, RSIDE)
def SEC(d_eq, q=0.0): return C.runner_section(C.runner_area(d_eq, q, VMAX), RA, RR)
LIM_X, LIM_Y = PX / 2 - MARGIN, PY / 2 - MARGIN

# ------------------------------------------------------------- positions
pitch_x = (CXMAX - CXMIN) + CAST_GAP
dr_span = (YR - CYMIN) * 2; pitch_y = dr_span + ROW_GAP
n_rows = L.get("rows") or max(1, int((2 * LIM_Y - dr_span) // pitch_y) + 1)
rows = [(j - (n_rows - 1) / 2) * pitch_y for j in range(n_rows)]
def ext_right(xo): return max(xo + CXMAX, xo + SHIFT - CXMIN, max(xo + r for r in [n["x"] for n in fd["necks"]] + [SHIFT - n["x"] for n in fd["necks"]]) + R)
def ext_left(xo): return min(xo + CXMIN, xo + SHIFT - CXMAX, min(xo + r for r in [n["x"] for n in fd["necks"]] + [SHIFT - n["x"] for n in fd["necks"]]) - R)
def row_xs(yc):
    if L.get("centre_pair"): return [0.0]     # one pair centred on the plate, filter on the runner between its risers
    xs0 = X_START if abs(yc) <= 45 else X_SIDE
    right0 = xs0 - min(CXMIN, SHIFT - CXMAX); left0 = -xs0 - max(CXMAX, SHIFT - CXMIN)
    nh = L.get("per_half")
    if not nh:
        nh = 0
        while ext_right(right0 + nh * pitch_x) <= LIM_X and ext_left(left0 - nh * pitch_x) >= -LIM_X: nh += 1
    return [right0 + k * pitch_x for k in range(nh)] + [left0 - k * pitch_x for k in range(nh)]
casts, risers, necks, aux = [], [], [], []
xs_all = []
for yc in rows:
    xs_lower = row_xs(yc); xs_all += xs_lower
    for xo in xs_lower:
        for b in AUX:                              # (riser x, riser y, boss-face y, runner y, spec) for A and the mirrored B casting
            aux.append((xo + b["x"], yc - YR + aux_yc(b), yc - YR + b["face_y"] - 1, yc, b))
            aux.append((xo + SHIFT - b["x"], yc + YR - aux_yc(b), yc + YR - b["face_y"] + 1, yc, b))
        casts += [(xo, yc - YR, False), (xo + SHIFT, yc + YR, True)]
        for xr in cd["risers"]: risers.append((xo + xr, yc))
        for n in fd["necks"]:
            necks.append((xo + n["x"], n, yc - YR + n["face_y"] - 1, yc))
            necks.append((xo + SHIFT - n["x"], n, yc + YR - n["face_y"] + 1, yc))
y_ext = max(rows) + YR - CYMIN
x_ext = max(ext_right(x) for x in xs_all if x >= 0)
n_half = max(len(row_xs(y)) for y in rows) / 2
print(f"cavities {len(casts)} ({n_rows} rows, pairs per row {[len(row_xs(y)) for y in rows]}), risers {len(risers)}, X extent ±{x_ext:.1f} (limit {LIM_X}), Y extent ±{y_ext:.1f} (limit {LIM_Y})")
if y_ext > LIM_Y + 0.5 or x_ext > LIM_X + 0.5: print("WARNING: layout exceeds the usable plate area")

# ------------------------------------------------------------- gating solids
Z_CUP_TOP, Z_SPRUE_TOP, Z_WELL_TOP, Z_FILT_BOT, Z_CH_BOT = PO.get("cup_top_z", 100.0), PO.get("sprue_top_z", 50.0), 8.0, -22.0, -32.0
FILT = PO.get("filter_size_mm", 50.0); CH = FILT / 2 - 4
RUN_END = min(LIM_X + 4, PX / 2 - 26)
Q_EST = [300.0]                                  # cm3/s, refined in the choke iteration
def gating(r_choke):
    global Z_CH_BOT
    r_top = r_choke * ((Z_CUP_TOP - 5 - Z_WELL_TOP) / (Z_CUP_TOP - 5 - Z_SPRUE_TOP)) ** 0.25
    run, wells, warn, segs, outs = [], [], [], [], []
    qr = Q_EST[0] / len(risers)                  # flow per riser
    ymax = max(rows) + 25.0
    side_rows = sorted({abs(y) for y in rows if abs(y) > 45})
    centre_rows = [y for y in rows if abs(y) <= 45]
    def n_ris(cond): return sum(1 for r in risers if cond(r))
    # ---- filter outlets (drag, chamber level): one per direction that carries flow, area >= Q_dir / v_max
    dirs = []
    for s_ in (1, -1):
        q = qr * n_ris(lambda r: np.sign(r[1]) == s_ and abs(r[1]) > 45)
        if q > 0: dirs.append(("y", s_, q))
        q = qr * n_ris(lambda r: abs(r[1]) <= 45 and np.sign(r[0]) == s_)
        if q > 0: dirs.append(("x", s_, q))
    A_need = {d: max(d[2] / VMAX, 1.0) for d in dirs}
    W_MAX = 2 * CH - 4
    H_CH = max(10.0, max(A / W_MAX for A in A_need.values()))
    Z_CH_BOT = Z_FILT_BOT - H_CH
    P = dict(cup=C.cone((0, 0, Z_SPRUE_TOP), r_top, 35.0, Z_CUP_TOP - Z_SPRUE_TOP), sprue=C.cone((0, 0, Z_WELL_TOP), r_choke, r_top, Z_SPRUE_TOP - Z_WELL_TOP),
             well=C.box(-FILT / 2, FILT / 2, -FILT / 2, FILT / 2, 0, Z_WELL_TOP), chamber=C.box(-CH, CH, -CH, CH, Z_CH_BOT, Z_FILT_BOT))
    for d in dirs:
        ax_, s_, q = d; A = A_need[d]; w = min(W_MAX, max(14.0, A / H_CH)); Lr = max(12.0, A / w)
        if ax_ == "y":
            run += [C.box(-w / 2, w / 2, s_ * (CH - 1), s_ * 45, Z_CH_BOT, Z_FILT_BOT), C.box(-w / 2, w / 2, s_ * (45 - Lr), s_ * 45, Z_FILT_BOT, 2.0 if RSIDE == "cope" else 0)]
        else:
            run += [C.box(s_ * (CH - 1), s_ * 45, -w / 2, w / 2, Z_CH_BOT, Z_FILT_BOT), C.box(s_ * (45 - Lr), s_ * 45, -w / 2, w / 2, Z_FILT_BOT, 2.0 if RSIDE == "cope" else 0)]
        outs.append(dict(dir=f"{'+' if s_ > 0 else '-'}{ax_.upper()}", w=w, h=H_CH, area_mm2=w * H_CH, rise_mm2=w * Lr, q_cm3_s=q, v_m_s=q / min(w * H_CH, w * Lr)))
    # ---- cross runner along Y (per side), stepped by the flow still to be delivered
    cross_by_n = {}
    for s_ in (1, -1):
        if not side_rows: continue
        pts_ = [33.0] + side_rows + [ymax]; nmax = len(side_rows)
        for i in range(len(pts_) - 1):
            n_down = max(nmax - i, 1); dd = max(C_TIP, C_ROOT * math.sqrt(n_down / nmax)) if i < nmax else C_TIP
            nr = n_ris(lambda r: np.sign(r[1]) == s_ and abs(r[1]) >= pts_[i + 1] - 0.1) if i < nmax else 0
            sc = SEC(dd, qr * nr); cross_by_n[nr] = sc
            run.append(RUN((0, s_ * pts_[i]), (0, s_ * pts_[i + 1]), sc))
            segs.append(dict(kind="cross", y0=s_ * pts_[i], y1=s_ * pts_[i + 1], q_cm3_s=qr * nr, v_m_s=qr * nr / sc["area"], **sc))
        wells.append(C.cyl((0, s_ * (ymax - 8), -32), (0, 0, 1), WELL["d"] / 2 + 3, 32))
    # ---- branch runners along X at every row line
    branch_by_n = {}; sec_ext = SEC(B_MIN)
    for yc in rows:
        for s_ in (1, -1):
            xs = sorted([abs(r[0]) for r in risers if abs(r[1] - yc) < 0.1 and math.copysign(1, r[0]) == s_])
            x0 = 33.0 if abs(yc) < 45 else 0.0
            pts_ = [x0] + xs
            for i in range(len(xs)):
                n = len(xs) - i; dd = max(B_MIN, B_ROOT * math.sqrt(n / len(xs)))
                sc = SEC(dd, qr * n); branch_by_n[n] = sc
                run.append(RUN((s_ * pts_[i], yc), (s_ * pts_[i + 1], yc), sc))
                segs.append(dict(kind="branch", y=yc, x0=s_ * pts_[i], x1=s_ * pts_[i + 1], q_cm3_s=qr * n, v_m_s=qr * n / sc["area"], **sc))
            run.append(RUN((s_ * xs[-1], yc), (s_ * RUN_END, yc), sec_ext))
            xw = RUN_END - WELL["d"] / 2
            gap = xw - WELL["d"] / 2 - (xs[-1] + math.sqrt(max(R ** 2 - (sec_ext["w"] / 2 + 2) ** 2, 0)))
            if gap >= 3.0:
                wells.append(C.cyl((s_ * xw, yc, -7 - WELL["depth"]), (0, 0, 1), WELL["d"] / 2, WELL["depth"] + 7))
            else:
                warn.append(f"no room for cold-metal well at row {yc:.1f} (gap {gap:.1f} mm)")
    for sg in segs:
        if sg["v_m_s"] > VMAX * 1.05: warn.append(f"runner velocity {sg['v_m_s']:.2f} m/s > {VMAX} in {sg['kind']} segment")
    A_out = sum(o["area_mm2"] for o in outs)
    if A_out < math.pi * r_choke ** 2: warn.append(f"filter outlets {A_out:.0f} mm2 < choke {math.pi * r_choke ** 2:.0f} mm2")
    P["runners"] = run + wells; P["n_wells"] = len(wells); P["warn"] = warn
    P["segs"] = segs; P["outlets"] = outs; P["cross_by_n"] = cross_by_n; P["branch_by_n"] = branch_by_n; P["sec_ext"] = sec_ext; P["H_CH"] = H_CH
    P["risers"] = [C.riser_solid(x, y, RZ0, RZ1, R, FLAT) for x, y in risers]
    sa = SEC(AUX[0].get("stub_d", 10.0)) if AUX else None
    P["aux"] = [C.riser_solid(x, y, b["z0"], b["z1"], b["D"] / 2, True) for x, y, yf, yr_, b in aux]
    P["aux_necks"] = [C.box(x - b["w"] / 2, x + b["w"] / 2, yf, y, -b["t"] / 2, b["t"] / 2) for x, y, yf, yr_, b in aux]
    P["runners"] = P.get("runners", []) + [RUN((x, y), (x, yr_), sa) for x, y, yf, yr_, b in aux]
    def _nz(n): z0 = n.get("z0", -n["t"] / 2); return z0, z0 + n["t"]
    def _ov(n, y0, y1): o = n.get("overlap", 0.0); return (y0 - o, y1) if y0 < y1 else (y0 + o, y1)   # extend over the casting top face (face end = y0)
    P["necks"] = [C.box(x - n["w"] / 2, x + n["w"] / 2, *_ov(n, y0, y1), *_nz(n)) for x, n, y0, y1 in necks]
    return P, r_top

def weights(P):
    runners = C.fuse(P["runners"]); ris = C.fuse(P["risers"] + P["aux"])
    v = dict(cup=C.vol(P["cup"]) * 0.35, sprue=C.vol(P["sprue"]), filter_area=C.vol(P["well"]) + C.vol(P["chamber"]) + FILT * FILT * 22 * 0.8,
             runners=C.vol(runners), risers=C.vol(C.fuse([ris, runners])) - C.vol(runners),
             necks=sum(n["w"] * n["t"] * max(abs(y1 - y0) - R - 1, 0) for x, n, y0, y1 in necks)
                   + sum(b["w"] * b["t"] * (b.get("gap", 4.0) + 1) for *_, b in aux))
    return v, runners, ris

T_FILL = PO.get("fill_time_s", 11.0); CD = PO.get("discharge_coeff", 0.75); T_SEC = PO.get("governing_section_mm", 8.0); K = PO.get("fluidity_K", 1.0)
He = (Z_CUP_TOP - 5 - Z_WELL_TOP) / 1000 - ((CZMAX / 1000) ** 2) / (2 * (CZMAX - CZMIN) / 1000)
r_c = 9.5
for it in range(3):
    P, r_top = gating(r_c); v, runners, ris = weights(P)
    Wc = len(casts) * V_CAST * rho_s / 1e6; W = Wc + sum(v.values()) * rho_s / 1e6
    Ac = W * 1000 / (rho_l * T_FILL * CD * math.sqrt(2 * 9.81 * He) * 100); r_c = math.sqrt(Ac * 100 / math.pi)
    Q_EST[0] = W * 1000 / rho_l / T_FILL
P, r_top = gating(r_c); v, runners, ris = weights(P)
Wc = len(casts) * V_CAST * rho_s / 1e6; W = Wc + sum(v.values()) * rho_s / 1e6
t_dietert = K * (1.41 + T_SEC / 14.59) * math.sqrt(W * 2.2046)
Q = W * 1000 / rho_l / T_FILL
cap, rate = PO.get("filter_capacity_kg", 40.0), PO.get("filter_rate_kg_s", 4.0)
for w_ in P["warn"]: print("WARNING:", w_)

# ------------------------------------------------------------- clearance check on one bay
bay_c = [c for c in casts if abs(c[1] - (rows[len(rows) // 2] - YR)) < 0.5 or abs(c[1] - (rows[len(rows) // 2] + YR)) < 0.5]
bay_c = sorted([c for c in bay_c if c[0] >= 0], key=lambda c: c[0])[:4]
inst = {c: C.placed(S, *c) for c in bay_c}
yc = rows[len(rows) // 2]
clear = {}
run_cyl = RUN((0, yc), (RUN_END, yc), P["branch_by_n"][max(P["branch_by_n"])])
clear["runner_to_casting"] = min(BRepExtrema_DistShapeShape(run_cyl, s).Value() for s in inst.values())
lo_b = [c for c in bay_c if not c[2]]; up_b = [c for c in bay_c if c[2]]
if len(lo_b) > 1: clear["casting_to_casting_along_row"] = BRepExtrema_DistShapeShape(inst[lo_b[0]], inst[lo_b[1]]).Value()
if len(rows) > 1:
    other = [c for c in casts if c[2] and abs(c[1] - (rows[len(rows) // 2 - 1] + YR)) < 0.5 and c[0] > 0]
    if other:
        o_ = min(other, key=lambda c: abs(c[0] - lo_b[0][0]))
        clear["casting_to_casting_between_rows"] = BRepExtrema_DistShapeShape(inst[lo_b[0]], C.placed(S, *o_)).Value()
rr = [r for r in risers if abs(r[1] - yc) < 0.1 and r[0] > 0][:3]
clear["riser_to_nearest_casting_(neck_gap)"] = min(BRepExtrema_DistShapeShape(C.riser_solid(x, y, RZ0, RZ1, R, FLAT), s).Value() for x, y in rr for s in inst.values())
print("clearances (mm):", {k: round(x, 1) for k, x in clear.items()})
min_sand = L.get("min_sand_mm", 5.0)
if clear["runner_to_casting"] < min_sand: print(f"WARNING: runner closer than {min_sand} mm to a casting")

res = dict(cavities=len(casts), rows=n_rows, pairs_per_row=int(2 * n_half), pairs_by_row=[len(row_xs(y)) for y in rows], casting_kg=V_CAST * rho_s / 1e6, castings_total_kg=Wc,
           gating_breakdown_kg={k: x * rho_s / 1e6 for k, x in v.items()}, poured_kg=W, yield_pct=100 * Wc / W,
           fill_time_s=T_FILL, dietert_time_s=t_dietert, fill_rate_kg_s=W / T_FILL, H_eff_mm=He * 1000, choke_area_cm2=Ac,
           choke_dia_mm=2 * r_c, sprue_top_dia_mm=2 * r_top, Q_cm3_s=Q, rows_y=rows, casts=casts, risers=risers, run_end=RUN_END,
           yr=YR, shift=SHIFT, riser=dict(D=2 * R, z0=RZ0, z1=RZ1, flat_bottom=FLAT), riser_vol_cm3=C.vol(C.riser_solid(0, 0, RZ0, RZ1, R, FLAT)) / 1000,
           aux_risers=[dict(x=x, y=y, face_y=yf, runner_y=yr_, D=b["D"], z0=b["z0"], z1=b["z1"], w=b["w"], t=b["t"], stub=SEC(b.get("stub_d", 10.0))) for x, y, yf, yr_, b in aux],
           branch=dict(root_d=B_ROOT, min_d=B_MIN, sections_by_n={str(k): v_ for k, v_ in P["branch_by_n"].items()}, extension=P["sec_ext"]),
           cross=dict(root_d=C_ROOT, tip_d=C_TIP, sections_by_n={str(k): v_ for k, v_ in P["cross_by_n"].items()}), wells=P["n_wells"],
           runner_style=dict(shape=f"rounded rectangle wholly in the {RSIDE}, flat face on the parting", side=RSIDE, aspect_h_w=RA, corner_r=RR, v_max_m_s=VMAX),
           runner_segments=P["segs"], filter_outlets=P["outlets"], chamber_depth_mm=P["H_CH"],
           max_runner_velocity_m_s=max(sg["v_m_s"] for sg in P["segs"]), outlet_area_vs_choke=sum(o["area_mm2"] for o in P["outlets"]) / (Ac * 100),
           casting_extent=dict(xmin=float(CXMIN), xmax=float(CXMAX), ymin=float(CYMIN), ymax=float(CYMAX), zmin=float(CZMIN), zmax=float(CZMAX)),
           clearances_mm=clear, filter=dict(capacity_kg=cap, rate_kg_s=rate, ok=bool(W <= cap and W / T_FILL <= rate)), warnings=P["warn"])
C.save_json(cfg, "layout.json", res)
print(json.dumps({k: (round(x, 3) if isinstance(x, float) else x) for k, x in res.items() if k not in ("casts", "risers", "rows_y", "runner_segments", "branch", "cross")}, indent=1, default=lambda o: round(o, 2)))
if not res["filter"]["ok"]: print("WARNING: poured weight or fill rate exceeds the filter rating - use a bigger filter")

if not a.no_step:
    gat = C.fuse([P["cup"], P["sprue"], P["well"], P["chamber"], runners, ris] + P["necks"] + P["aux_necks"])
    C.write_step(gat, C.out_path(cfg, "gating_only.step"))
    from OCP.STEPCAFControl import STEPCAFControl_Writer
    from OCP.TDocStd import TDocStd_Document
    from OCP.TCollection import TCollection_ExtendedString
    from OCP.XCAFDoc import XCAFDoc_DocumentTool
    from OCP.TDataStd import TDataStd_Name
    from OCP.TopLoc import TopLoc_Location
    from OCP.gp import gp_Trsf, gp_Ax1, gp_Pnt, gp_Dir, gp_Vec
    from OCP.STEPControl import STEPControl_AsIs
    doc = TDocStd_Document(TCollection_ExtendedString("XmlXCAF")); st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    asm = st.NewShape(); TDataStd_Name.Set_s(asm, TCollection_ExtendedString("GATING_LAYOUT"))
    cl = st.AddShape(S, False); TDataStd_Name.Set_s(cl, TCollection_ExtendedString("CASTING"))
    gl = st.AddShape(gat, False); TDataStd_Name.Set_s(gl, TCollection_ExtendedString("GATING_AND_RISERS"))
    for xo, yo, rot in casts:
        tr = gp_Trsf()
        if rot: tr.SetRotation(gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1)), math.pi)
        t2 = gp_Trsf(); t2.SetTranslation(gp_Vec(xo, yo, 0)); t2.Multiply(tr); st.AddComponent(asm, cl, TopLoc_Location(t2))
    st.AddComponent(asm, gl, TopLoc_Location()); st.UpdateAssemblies()
    w = STEPCAFControl_Writer(); w.SetNameMode(True); w.Transfer(doc, STEPControl_AsIs); w.Write(C.out_path(cfg, "layout_assembly.step"))
    print("STEP written: gating_only.step, layout_assembly.step")
