import ezdxf, math, random
from shapely.geometry import LineString, Polygon, Point, box
from shapely.ops import unary_union
random.seed(3)
W,H,gap=640,2520,1.6
panel=box(0,0,W,H)
lines=[]
# horizontal wavy lines
for y in range(0,H+230,230):
    pts=[(x, y+25*math.sin(x/90+y)) for x in range(-10,W+11,8)]
    lines.append(LineString(pts))
# verticals by band
for k in range(0,H,230):
    for x in (110+random.uniform(-40,40), 330+random.uniform(-40,40), 480+random.uniform(-40,40)):
        lines.append(LineString([(x,k-70),(x+random.uniform(-60,60),k+300)]).intersection(box(-1,k-3,W+1,k+233)))
# diagonals
lines.append(LineString([(0,900),(640,1300)]))
lines.append(LineString([(0,1700),(640,1500)]))
# medallion
c=Point(320,1200)
lines.append(c.buffer(170,quad_segs=64).exterior)
lines.append(c.buffer(70,quad_segs=64).exterior)
lead=unary_union([l.buffer(gap/2,cap_style=2,quad_segs=16) for l in lines])
pieces=panel.difference(lead)
# remove everything inside the medallion ring except ring+center: keep as is (lines inside circle get cut) -> clear inside
medal=c.buffer(170-gap/2,quad_segs=64)
pieces=pieces.difference(medal)
ring=c.buffer(170-gap/2,quad_segs=64).difference(c.buffer(70+gap/2,quad_segs=64))
center=c.buffer(70-gap/2,quad_segs=64)
polys=list(pieces.geoms)+[ring,center]
polys=[p for p in polys if p.area>20]
print('pieces',len(polys))
def write(fname, unit_scale, insunits):
    doc=ezdxf.new('R2010'); doc.header['$INSUNITS']=insunits
    msp=doc.modelspace()
    for i,p in enumerate(polys):
        for ring in [p.exterior]+list(p.interiors):
            pts=[(x/unit_scale,y/unit_scale) for x,y in ring.coords]
            if i%3==0:  # exploded lines like Fusion
                for a,b in zip(pts,pts[1:]): msp.add_line(a,b)
            elif i%3==1:
                msp.add_lwpolyline(pts[:-1],close=True)
            else:  # split into 2 open polylines
                m=len(pts)//2
                msp.add_lwpolyline(pts[:m+1]); msp.add_lwpolyline(pts[m:])
    doc.saveas(fname)
write('panneau_mm.dxf',1,4)
write('panneau_cm.dxf',10,5)
# curves test: piece made of arc + spline + lines, and a circle, an ellipse
doc=ezdxf.new('R2010'); doc.header['$INSUNITS']=4; msp=doc.modelspace()
msp.add_line((0,0),(100,0)); msp.add_arc((100,50),50,-90,90); msp.add_line((100,100),(0,100))
msp.add_spline([(0,100),(-30,70),(20,40),(0,0)])  # fit points spline through endpoints
msp.add_circle((300,50),40)
msp.add_ellipse((500,50),(60,0),0.5)
doc.saveas('courbes.dxf')
