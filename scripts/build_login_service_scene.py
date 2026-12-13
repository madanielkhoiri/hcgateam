import bpy, math, os
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.frame_start = 1
bpy.context.scene.frame_end = 160
bpy.context.scene.render.fps = 24

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'frontend', 'public', 'models', 'login', 'service-scenes.glb'))

def mat(name, color, metallic=0.0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.metallic=metallic; m.roughness=.62; return m
WHITE=mat('white',(.94,.97,1)); BLUE=mat('hc-blue',(.04,.36,.86)); NAVY=mat('navy',(.04,.1,.2)); SKIN=mat('skin',(.82,.48,.3)); GREEN=mat('ga-green',(.02,.48,.25)); ORANGE=mat('civil-orange',(.95,.48,.02)); SAND=mat('sand',(.58,.31,.12)); GLASS=mat('glass',(.22,.47,.65),.15); METAL=mat('metal',(.32,.38,.43),.7)

def cube(name, loc, scale, material, parent=None, bevel=.06):
    bpy.ops.mesh.primitive_cube_add(location=loc); o=bpy.context.object; o.name=name; o.scale=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel: mod=o.modifiers.new('soft edges','BEVEL'); mod.width=bevel; mod.segments=2
    o.data.materials.append(material); o.parent=parent; return o
def sphere(name,loc,scale,material,parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, location=loc); o=bpy.context.object; o.name=name; o.scale=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(material); o.parent=parent; return o
def cyl(name,loc,r,depth,material,parent=None,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=r,depth=depth,location=loc,rotation=rot); o=bpy.context.object; o.name=name; o.data.materials.append(material); o.parent=parent; return o
def cone(name,loc,radius,depth,material,parent=None):
    bpy.ops.mesh.primitive_cone_add(vertices=9,radius1=radius,radius2=radius*.08,depth=depth,location=loc); o=bpy.context.object; o.name=name; o.data.materials.append(material); o.parent=parent; return o
def empty(name,loc=(0,0,0),parent=None):
    o=bpy.data.objects.new(name,None); bpy.context.collection.objects.link(o); o.location=loc; o.parent=parent; return o
def key(o, frame, loc=None, rot=None, scale=None):
    if loc is not None:o.location=loc;o.keyframe_insert('location',frame=frame)
    if rot is not None:o.rotation_euler=rot;o.keyframe_insert('rotation_euler',frame=frame)
    if scale is not None:o.scale=scale;o.keyframe_insert('scale',frame=frame)

def person(name,x,z,shirt,facing=1,seated=False):
    root=empty(name,(x,0,z)); root.rotation_euler[2]=0
    pelvis_z=.58 if seated else .8
    cube(name+'_body',(0,0,pelvis_z+.48),(.23,.16,.45),shirt,root,.1); sphere(name+'_head',(0,0,pelvis_z+1.12),(.25,.22,.28),SKIN,root); sphere(name+'_hair',(0,.015,pelvis_z+1.22),(.26,.23,.16),NAVY,root)
    # arms are pivots at shoulders; hands remain attached to forearms
    la=empty(name+'_arm_l',(-.28,0,pelvis_z+.78),root); ra=empty(name+'_arm_r',(.28,0,pelvis_z+.78),root)
    cyl(name+'_fore_l',(0,0,-.28),.07,.56,shirt,la); cyl(name+'_fore_r',(0,0,-.28),.07,.56,shirt,ra); sphere(name+'_hand_l',(0,0,-.58),(.09,.09,.09),SKIN,la); sphere(name+'_hand_r',(0,0,-.58),(.09,.09,.09),SKIN,ra)
    if seated:
        for side in (-1,1):
            thigh=empty(name+f'_thigh{side}',(side*.14,0,.58),root); thigh.rotation_euler[0]=math.radians(88); cyl(name+f'_upperleg{side}',(0,0,-.24),.09,.48,NAVY,thigh)
            shin=empty(name+f'_shin{side}',(side*.14,-.24,.58),root); cyl(name+f'_lowerleg{side}',(0,0,-.26),.085,.52,NAVY,shin)
    else:
        cyl(name+'_leg_l',(-.13,0,.3),.09,.6,NAVY,root); cyl(name+'_leg_r',(.13,0,.3),.09,.6,NAVY,root)
    root.scale.x=facing
    return root,la,ra

# HC lane: exact seated contact, desk and chairs share the same floor reference.
lane=2.05; cube('HC_floor',(1.0,.25,lane-.83),(2.3,.72,.05),WHITE)
cube('HC_desk',(1.05,0,lane-.08),(.72,.35,.07),WHITE); cube('HC_leg1',(.48,0,lane-.48),(.05,.05,.4),METAL); cube('HC_leg2',(1.62,0,lane-.48),(.05,.05,.4),METAL)
for x,c in ((.05,BLUE),(2.05,NAVY)):
    cube('chair_seat',(x,0,lane-.55),(.3,.3,.06),c); cube('chair_back',(x,.25,lane-.22),(.3,.06,.35),c)
hc,hcl,hcr=person('HC_officer',.05,lane-1.15,BLUE,1,True); guest,gl,gr=person('HC_guest',2.05,lane-1.15,WHITE,-1,True)
for arm,sign in ((hcl,1),(hcr,-1)):
    for f,a in ((1,-48),(40,-62),(80,-48),(120,-62),(160,-48)): key(arm,f,rot=(math.radians(a),0,math.radians(sign*9)))
for arm,sign in ((gl,1),(gr,-1)):
    for f,a in ((1,-20),(80,-32),(160,-20)): key(arm,f,rot=(math.radians(a),0,math.radians(sign*5)))

# GA lane: hand, tool and service target form one hierarchy.
lane=0; cube('GA_floor',(1.0,.25,lane-.84),(2.3,.72,.05),WHITE); cube('AC_body',(1.22,.08,lane+.18),(.72,.24,.62),WHITE); cube('AC_panel',(.72,-.18,lane+.12),(.24,.04,.38),NAVY); cube('AC_display',(.72,-.23,lane+.12),(.12,.02,.16),ORANGE)
tech,tl,tr=person('GA_technician',-.15,lane-1.35,GREEN,1,False)
tool=cyl('service_tool',(0,0,-.66),.035,.55,METAL,tr,rot=(0,0,math.radians(12))); cube('tool_handle',(0,0,-.38),(.07,.05,.12),ORANGE,tr)
for f,a in ((1,-52),(30,-72),(55,-58),(80,-76),(105,-58),(130,-72),(160,-52)): key(tr,f,rot=(math.radians(a),0,math.radians(-56)))
for f,a in ((1,-35),(80,-44),(160,-35)): key(tl,f,rot=(math.radians(a),0,math.radians(-30)))

# Civil lane: coordinated excavator, source pile, carried material and dump bed.
lane=-2.05; cube('Civil_floor',(1,.25,lane-.86),(2.3,.72,.05),WHITE)
truck=empty('dump_truck',(-.45,0,lane-.7)); cube('truck_bed',(0,0,.35),(.58,.3,.2),ORANGE,truck); cube('truck_cab',(-.72,0,.35),(.28,.29,.36),ORANGE,truck)
for x in (-.65,-.15,.4): cyl('wheel',(x,-.31,.1),.15,.12,NAVY,truck,rot=(math.pi/2,0,0))
load=cube('truck_sand',(0,0,.58),(.5,.25,.04),SAND,truck,.03)
exc=empty('excavator',(1.38,0,lane-.72)); cube('tracks',(0,0,.12),(.62,.28,.16),NAVY,exc); cube('cab',(.28,0,.55),(.3,.27,.35),ORANGE,exc)
boom=empty('boom',(.05,0,.62),exc); cube('boom_mesh',(-.48,0,.08),(.55,.08,.08),ORANGE,boom,.03); bucket=empty('bucket',(-1.02,0,.05),boom); cube('bucket_mesh',(-.12,0,-.08),(.2,.22,.14),METAL,bucket,.03)
pile=cone('source_sand',(1.75,0,lane-.65),.62,.42,SAND); pile.scale.y=.72
carried=cone('bucket_sand',(0,0,-.2),.16,.13,SAND,bucket); carried.scale.y=.75; carried.hide_render=False
for f,r in ((1,-20),(28,-52),(52,-18),(78,28),(105,28),(132,-20),(160,-20)): key(boom,f,rot=(0,math.radians(r),0))
for f,r in ((1,10),(28,-30),(52,18),(78,38),(105,-18),(132,10),(160,10)): key(bucket,f,rot=(0,math.radians(r),0))
for f,s in ((1,(1,1,1)),(28,(1,1,1)),(55,(.82,.82,.82)),(105,(.72,.72,.72)),(160,(1,1,1))): key(pile,f,scale=s)
for f,s in ((1,(1,.08,1)),(72,(1,.08,1)),(108,(1,1,1)),(160,(1,.08,1))): key(load,f,scale=s)
for f,s in ((1,(0,0,0)),(25,(0,0,0)),(34,(1,1,1)),(92,(1,1,1)),(103,(0,0,0)),(160,(0,0,0))): key(carried,f,scale=s)

for fc in bpy.data.actions:
    for curve in fc.fcurves:
        for kp in curve.keyframe_points: kp.interpolation='BEZIER'

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=True, export_frame_range=True, export_apply=True)
print('EXPORTED',OUT)
