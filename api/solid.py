"""Single JSON job. The server supplies numeric, validated outlines only."""
import json
import sys
import FreeCAD as App
import Part

def build(job):
    u,v,w = {"XY":(0,1,2), "XZ":(0,2,1), "YZ":(1,2,0)}[job["plane"]]
    def vec(x,y,z):
        p = [0,0,0]
        p[u],p[v],p[w] = x,y,z
        return App.Vector(*p)
    normal = vec(0,0,1)
    def prism(ring):
        if isinstance(ring[0],list):
            wire = Part.makePolygon([vec(x,y,job["offset"]) for x,y in ring+[ring[0]]])
        else:
            x,y,r = ring
            wire = Part.Wire([Part.makeCircle(r,vec(x,y,job["offset"]),normal)])
        return Part.Face(wire).extrude(normal * job["depth"])
    solid = prism(job["rings"][0])
    mode,r = job["edge"],job["radius"]
    if mode != "sharp":
        if not isinstance(job["rings"][0][0],list):
            raise ValueError("Round profiles have no outer corners")
        edges = [e for e in solid.Edges if abs(e.tangentAt(0).dot(normal)) > .999999]
        solid = (solid.makeFillet if mode == "fillet" else solid.makeChamfer)(r,edges)
    for ring in job["rings"][1:]:
        hole = prism(ring)
        old = solid.Volume
        solid = solid.cut(hole)
        if abs(old-solid.Volume-hole.Volume)>max(1e-6,hole.Volume*1e-6):
            raise ValueError("Corner treatment crosses a cutout")
    if solid.isNull() or not solid.isValid() or len(solid.Solids)!=1 or solid.Volume<=0:
        raise ValueError("Invalid solid. Reduce the radius or check the profile.")
    vertices, faces = solid.tessellate(0.05)
    if len(faces)>35000:
        raise ValueError("Simplify the profile before meshing")
    return dict(version=".".join(App.Version()[:3]), volume=solid.Volume, area=solid.Area,
        shape=dict(kernelMass=dict(volume=solid.Volume/1e9,
                                  centroid=[c/1000 for c in solid.Solids[0].CenterOfMass]),
                   points=[round(c/1000,11) for p in vertices for c in p],
                   index=[i for f in faces for i in f]))

if __name__ == "__main__":
    try:
        result = build(json.load(sys.stdin))
    except Exception:
        result = {"error": "Could not construct the solid. Check the profile and corner treatment."}
    print(json.dumps(result,allow_nan=False))
