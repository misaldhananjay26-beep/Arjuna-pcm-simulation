extends Node3D
## Arjuna 3D Projectile Lab — Godot 4.7.2.
## Original Arjuna art and code. Real RigidBody3D ballistics: the ball is launched
## from (0, launch_height, 0) with v = speed * (cos a, sin a, 0) under the selected
## gravity, collides with the ground and the target, bounces and rolls.
## Analytic check: u=25, 45 deg, g=9.8, h=0 -> R=63.78 m, H=15.94 m, T=3.61 s
##            u=25, 45 deg, g=9.8, h=10 -> R=72.56 m, H=25.94 m, T=4.10 s

const GRAVITIES := {"Earth": 9.8, "Moon": 1.62, "Mars": 3.71, "Jupiter": 24.79}
const BALL_R := 0.5
const BARREL_LEN := 1.8

var angle_deg := 45.0
var speed := 25.0
var launch_h := 0.0
var gravity_name := "Earth"
var gravity := 9.8
var target_dist := 40.0
var follow_ball := false
var muted := false

var ball: RigidBody3D
var cannon_pivot: Node3D
var pedestal: MeshInstance3D
var pedestal_base: MeshInstance3D
var target_root: Node3D
var target_area: Area3D
var dust: GPUParticles3D
var confetti: GPUParticles3D
var kabir: Node3D
var kabir_arm_r: Node3D
var kabir_body: MeshInstance3D
var cam: Camera3D
var arc_dots: Array[MeshInstance3D] = []
var land_marker: MeshInstance3D
var clouds: Array[MeshInstance3D] = []

var flying := false
var landed := false
var hit := false
var flight_t := 0.0
var max_y := 0.0
var landed_x := 0.0
var land_timer := 0.0
var score := 0
var shots := 0
var hits := 0
var kabir_cheer := 0.0
var elapsed := 0.0

# UI refs
var lbl_predict: Label
var lbl_measured: Label
var lbl_score: Label
var lbl_tip: Label
var lbl_big: Label
var val_angle: Label
var val_speed: Label
var val_height: Label
var val_target: Label
var sld_angle: HSlider
var sld_speed: HSlider
var sld_height: HSlider
var sld_target: HSlider
var btn_fire: Button
var btn_sound: Button
var grav_buttons := {}

var sounds := {}

# autotest (headless physics check)
var autotest := false
var autotest_h := 0.0
var autotest_stage := 0
var autotest_timer := 0.0

func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	# NOTE: user args keep their leading dashes, e.g. ["--autotest"].
	for a in args:
		var n := a.trim_prefix("--")
		if n == "autotest":
			autotest = true
		elif n.begins_with("autotest-h="):
			autotest_h = float(n.trim_prefix("autotest-h="))
			autotest = true
	_apply_gravity()
	_build_environment()
	_build_cannon()
	_build_kabir()
	_build_target()
	_build_ball()
	_build_particles()
	_build_sounds()
	_build_ui()
	_update_all()
	if autotest:
		launch_h = autotest_h
		_update_all()
		autotest_stage = 0
		autotest_timer = 0.0

# ---------------- materials ----------------
func _mat(color: Color, rough := 0.9) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	return m

func _box(size: Vector3, mat: Material, pos: Vector3, parent: Node) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi

func _cyl(r_top: float, r_bot: float, h: float, mat: Material, pos: Vector3, parent: Node) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = r_top
	mesh.bottom_radius = r_bot
	mesh.height = h
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi

func _sphere(r: float, mat: Material, pos: Vector3, parent: Node) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = r
	mesh.height = r * 2.0
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi

# ---------------- environment ----------------
func _build_environment() -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color(0.25, 0.55, 0.95)
	sm.sky_horizon_color = Color(0.75, 0.88, 0.98)
	sm.ground_bottom_color = Color(0.35, 0.55, 0.35)
	sm.ground_horizon_color = Color(0.75, 0.88, 0.95)
	sm.sun_angle_max = 30.0
	sky.sky_material = sm
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	e.ambient_light_energy = 0.7
	e.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.environment = e
	add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-50, -30, 0)
	sun.shadow_enabled = true
	sun.light_energy = 1.1
	add_child(sun)

	cam = Camera3D.new()
	cam.fov = 55.0
	cam.position = Vector3(2, 14, 34)
	cam.current = true
	add_child(cam)
	cam.look_at(Vector3(26, 4, 0), Vector3.UP)

	# Ground: long green field (covers Earth/Mars ranges; Moon shots are caught
	# by the virtual-ground safety net in _process).
	# NOTE: the ground's top surface is at y=-0.5, so a ball whose centre is
	# at y=0 rests exactly on it. Heights in the lab are measured to the
	# ball's centre, so the analytic launch point (0, h, 0) never overlaps
	# the ground — at h=0 the ball sits on the field, not inside it.
	var ground := StaticBody3D.new()
	ground.set_meta("kind", "ground")
	var gcol := CollisionShape3D.new()
	var gshape := BoxShape3D.new()
	gshape.size = Vector3(520, 1, 90)
	gcol.shape = gshape
	gcol.position = Vector3(200, -1.0, 0)
	ground.add_child(gcol)
	var gmesh := MeshInstance3D.new()
	var gbox := BoxMesh.new()
	gbox.size = Vector3(520, 1, 90)
	gmesh.mesh = gbox
	gmesh.material_override = _mat(Color(0.35, 0.65, 0.30))
	gmesh.position = Vector3(200, -1.0, 0)
	ground.add_child(gmesh)
	add_child(ground)

	# Lighter firing lane
	var lane := MeshInstance3D.new()
	var lane_box := BoxMesh.new()
	lane_box.size = Vector3(520, 0.06, 6)
	lane.mesh = lane_box
	lane.material_override = _mat(Color(0.55, 0.78, 0.38))
	lane.position = Vector3(200, -0.47, 0)
	add_child(lane)

	# Distance markers every 10 m up to 200 m
	for d in range(0, 201, 10):
		var tick := MeshInstance3D.new()
		var tb := BoxMesh.new()
		tb.size = Vector3(0.25, 0.08, 3.0)
		tick.mesh = tb
		tick.material_override = _mat(Color(1, 1, 1))
		tick.position = Vector3(d, -0.44, 4.5)
		add_child(tick)
		if d % 20 == 0:
			var lab := Label3D.new()
			lab.text = str(d) + " m"
			lab.font_size = 64
			lab.pixel_size = 0.012
			lab.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			lab.modulate = Color(0.15, 0.15, 0.15)
			lab.position = Vector3(d, 1.0, 6.5)
			add_child(lab)

	# Mountains (cones) far behind the field
	var mcols := [Color(0.45, 0.55, 0.55), Color(0.38, 0.5, 0.42), Color(0.5, 0.55, 0.6)]
	var mpos := [Vector3(-30, 0, -38), Vector3(30, 0, -42), Vector3(90, 0, -38), Vector3(150, 0, -40), Vector3(210, 0, -42)]
	for i in range(mpos.size()):
		var m := _cyl(0.0, 26.0, 34.0, _mat(mcols[i % mcols.size()]), mpos[i] + Vector3(0, 16.5, 0), self)
		m.scale = Vector3(1.0, 1.0 + 0.15 * (i % 3), 1.0)
		# snow cap
		_cyl(0.0, 7.0, 9.0, _mat(Color(0.95, 0.97, 1.0)), mpos[i] + Vector3(0, 30.0, 0), self)

	# Trees along the sides (out of the firing lane)
	var tree_x := [-14.0, -6.0, 8.0, 24.0, 48.0, 72.0, 96.0, 120.0, 150.0]
	for i in range(tree_x.size()):
		var z := 12.0 if i % 2 == 0 else -12.0
		var trunk := _cyl(0.18, 0.25, 1.6, _mat(Color(0.45, 0.30, 0.16)), Vector3(tree_x[i], 0.3, z), self)
		_cyl(0.0, 1.6, 3.2, _mat(Color(0.20, 0.50, 0.22)), Vector3(tree_x[i], 2.3, z), self)
		_cyl(0.0, 1.1, 2.2, _mat(Color(0.24, 0.58, 0.26)), Vector3(tree_x[i], 3.7, z), self)

	# Drifting clouds
	for i in range(4):
		var c := _sphere(2.2, _mat(Color(1, 1, 1, 0.92), 1.0), Vector3(-20 + i * 45, 26 + (i % 2) * 4, -18 - (i % 3) * 6), self)
		c.scale = Vector3(1.8, 0.55, 1.0)
		clouds.append(c)

# ---------------- cannon ----------------
func _build_cannon() -> void:
	# Pedestal: blue box whose top is at launch height (min 0.3 so the cannon
	# is visible even at h=0). The cannon pivot sits exactly at (0, launch_h, 0)
	# so the ball launches from the textbook point (0, h, 0).
	pedestal_base = _box(Vector3(2.6, 0.3, 2.6), _mat(Color(0.35, 0.35, 0.38)), Vector3(0, -0.35, 0), self)
	pedestal = _box(Vector3(1.8, 1.0, 1.8), _mat(Color(0.16, 0.45, 0.85)), Vector3(0, 0.0, 0), self)

	cannon_pivot = Node3D.new()
	cannon_pivot.position = Vector3(0, launch_h, 0)
	add_child(cannon_pivot)

	# Cannon body: dark base + red barrel pointing along +X from the pivot.
	# The ball spawns at the pivot (inside the barrel mouth) so the launch
	# point is exactly (0, h, 0); it emerges from the barrel in ~0.07 s.
	_box(Vector3(1.2, 0.7, 1.2), _mat(Color(0.20, 0.20, 0.22)), Vector3(0, -0.15, 0), cannon_pivot)
	var barrel := _cyl(0.55, 0.62, BARREL_LEN, _mat(Color(0.85, 0.15, 0.15), 0.5), Vector3(BARREL_LEN / 2.0, 0, 0), cannon_pivot)
	barrel.rotation_degrees = Vector3(0, 0, -90)
	_cyl(0.62, 0.62, 0.25, _mat(Color(0.15, 0.15, 0.15)), Vector3(BARREL_LEN - 0.1, 0, 0), cannon_pivot).rotation_degrees = Vector3(0, 0, -90)
	# Wheels (centred on the pivot so they rest on the ground at h=0)
	_cyl(0.5, 0.5, 0.25, _mat(Color(0.15, 0.15, 0.15)), Vector3(0, 0, 0.75), cannon_pivot).rotation_degrees = Vector3(90, 0, 0)
	_cyl(0.5, 0.5, 0.25, _mat(Color(0.15, 0.15, 0.15)), Vector3(0, 0, -0.75), cannon_pivot).rotation_degrees = Vector3(90, 0, 0)

	# Height ruler beside the pedestal (0-20 m)
	for h in range(0, 21, 5):
		var lab := Label3D.new()
		lab.text = str(h) + " m"
		lab.font_size = 48
		lab.pixel_size = 0.01
		lab.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lab.modulate = Color(0.1, 0.1, 0.1)
		lab.position = Vector3(-2.2, float(h), 0)
		add_child(lab)
		var tick := _box(Vector3(0.5, 0.08, 0.08), _mat(Color(0.1, 0.1, 0.1)), Vector3(-1.6, float(h), 0), self)

# ---------------- Kabir (low-poly 3D guide, orange helmet) ----------------
func _build_kabir() -> void:
	kabir = Node3D.new()
	kabir.position = Vector3(-3.4, -0.5, 3.2)
	kabir.rotation_degrees = Vector3(0, -35, 0)
	add_child(kabir)
	var skin := _mat(Color(0.79, 0.54, 0.37))
	var orange := _mat(Color(0.95, 0.45, 0.10))
	var dark := _mat(Color(0.16, 0.20, 0.35))
	# legs
	_box(Vector3(0.30, 0.75, 0.30), dark, Vector3(-0.20, 0.38, 0), kabir)
	_box(Vector3(0.30, 0.75, 0.30), dark, Vector3(0.20, 0.38, 0), kabir)
	# torso: orange vest over teal shirt
	kabir_body = _box(Vector3(0.95, 1.05, 0.55), orange, Vector3(0, 1.28, 0), kabir)
	_box(Vector3(0.99, 0.35, 0.57), _mat(Color(0.08, 0.60, 0.55)), Vector3(0, 1.05, 0), kabir)
	# left arm (down)
	var arm_l := _cyl(0.13, 0.13, 0.85, skin, Vector3(-0.60, 1.25, 0), kabir)
	arm_l.rotation_degrees = Vector3(0, 0, 12)
	# right arm on a pivot at the shoulder so it can wave
	kabir_arm_r = Node3D.new()
	kabir_arm_r.position = Vector3(0.58, 1.70, 0)
	kabir.add_child(kabir_arm_r)
	_cyl(0.13, 0.13, 0.85, skin, Vector3(0, -0.42, 0), kabir_arm_r)
	# head + helmet
	_sphere(0.42, skin, Vector3(0, 2.25, 0), kabir)
	_sphere(0.15, _mat(Color(0.1, 0.1, 0.1)), Vector3(-0.15, 2.30, 0.38), kabir)
	_sphere(0.15, _mat(Color(0.1, 0.1, 0.1)), Vector3(0.15, 2.30, 0.38), kabir)
	var helmet := _sphere(0.48, orange, Vector3(0, 2.42, 0), kabir)
	helmet.scale = Vector3(1.0, 0.62, 1.0)
	_cyl(0.55, 0.55, 0.08, orange, Vector3(0, 2.34, 0), kabir)

# ---------------- target ----------------
func _build_target() -> void:
	target_root = Node3D.new()
	target_root.position = Vector3(target_dist, 0, 0)
	add_child(target_root)
	# ground ring (red/white)
	_cyl(2.5, 2.5, 0.12, _mat(Color(0.85, 0.15, 0.15)), Vector3(0, -0.44, 0), target_root)
	_cyl(1.6, 1.6, 0.14, _mat(Color(1, 1, 1)), Vector3(0, -0.43, 0), target_root)
	# pole + flag
	_cyl(0.09, 0.09, 4.2, _mat(Color(0.85, 0.85, 0.85)), Vector3(0, 1.6, 0), target_root)
	var pole := StaticBody3D.new()
	pole.set_meta("kind", "target")
	var pcol := CollisionShape3D.new()
	var pshape := CylinderShape3D.new()
	pshape.radius = 0.12
	pshape.height = 4.2
	pcol.shape = pshape
	pcol.position = Vector3(0, 1.6, 0)
	pole.add_child(pcol)
	target_root.add_child(pole)
	_box(Vector3(1.3, 0.8, 0.06), _mat(Color(0.9, 0.12, 0.12)), Vector3(0.7, 3.2, 0), target_root)
	# hit zone
	target_area = Area3D.new()
	var acol := CollisionShape3D.new()
	var ashape := SphereShape3D.new()
	ashape.radius = 2.6
	acol.shape = ashape
	acol.position = Vector3(0, 0.7, 0)
	target_area.add_child(acol)
	target_root.add_child(target_area)
	target_area.body_entered.connect(_on_target_area_body_entered)

# ---------------- ball ----------------
func _build_ball() -> void:
	ball = RigidBody3D.new()
	ball.freeze = true
	ball.mass = 1.0
	ball.linear_damp = 0.0
	ball.angular_damp = 0.0
	# body_entered only fires with contact monitoring enabled (default off).
	ball.contact_monitor = true
	ball.max_contacts_reported = 4
	var pm := PhysicsMaterial.new()
	pm.bounce = 0.45
	pm.friction = 0.8
	ball.physics_material_override = pm
	var col := CollisionShape3D.new()
	var shape := SphereShape3D.new()
	shape.radius = BALL_R
	col.shape = shape
	ball.add_child(col)
	var mesh := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = BALL_R
	sm.height = BALL_R * 2.0
	mesh.mesh = sm
	mesh.material_override = _mat(Color(1.0, 0.55, 0.05), 0.4)
	ball.add_child(mesh)
	add_child(ball)
	ball.body_entered.connect(_on_ball_body_entered)
	# landing marker (small flag where the last shot landed)
	land_marker = _sphere(0.3, _mat(Color(1.0, 0.75, 0.0)), Vector3(0, -5, 0), self)

# ---------------- particles ----------------
func _make_particles(amount: int, lifetime: float, color: Color, vel: float, up: float, spread_deg: float, psize: float) -> GPUParticles3D:
	var p := GPUParticles3D.new()
	p.amount = amount
	p.lifetime = lifetime
	p.one_shot = true
	p.explosiveness = 0.9
	p.emitting = false
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	pm.emission_sphere_radius = 0.4
	pm.direction = Vector3(0, 1, 0)
	pm.spread = spread_deg
	pm.initial_velocity_min = vel * 0.5
	pm.initial_velocity_max = vel
	pm.gravity = Vector3(0, -9.8, 0)
	pm.damping_min = 1.0
	pm.damping_max = 2.0
	pm.scale_min = psize * 0.6
	pm.scale_max = psize
	pm.color = color
	p.process_material = pm
	var mesh := SphereMesh.new()
	mesh.radius = 0.16
	mesh.height = 0.32
	p.draw_pass_1 = mesh
	add_child(p)
	return p

func _build_particles() -> void:
	dust = _make_particles(26, 0.8, Color(0.72, 0.62, 0.45), 3.5, 0, 55.0, 1.0)
	confetti = _make_particles(90, 1.4, Color(1.0, 0.8, 0.1), 7.0, 0, 65.0, 0.8)

# ---------------- sounds ----------------
func _build_sounds() -> void:
	for n in ["boom", "whoosh", "thud", "chime", "click"]:
		var player := AudioStreamPlayer.new()
		player.stream = load("res://sounds/" + n + ".wav")
		player.bus = "Master"
		add_child(player)
		sounds[n] = player

func play_sound(n: String) -> void:
	if muted:
		return
	if sounds.has(n):
		(sounds[n] as AudioStreamPlayer).play()


# ---------------- physics ----------------
func _apply_gravity() -> void:
	var space := get_world_3d().space
	PhysicsServer3D.area_set_param(space, PhysicsServer3D.AREA_PARAM_GRAVITY, gravity)
	# The default physics area damps bodies (linear damp 0.1), which would
	# silently shorten every shot. Real projectile motion has no air drag here.
	PhysicsServer3D.area_set_param(space, PhysicsServer3D.AREA_PARAM_LINEAR_DAMP, 0.0)
	PhysicsServer3D.area_set_param(space, PhysicsServer3D.AREA_PARAM_ANGULAR_DAMP, 0.0)

func launch_dir() -> Vector3:
	var a := deg_to_rad(angle_deg)
	return Vector3(cos(a), sin(a), 0)

func muzzle_pos() -> Vector3:
	# Ball launches from exactly (0, launch_h, 0): the textbook point.
	return Vector3(0, launch_h, 0)

func predicted() -> Dictionary:
	var a := deg_to_rad(angle_deg)
	var vx := speed * cos(a)
	var vy := speed * sin(a)
	var t := (vy + sqrt(vy * vy + 2.0 * gravity * launch_h)) / gravity
	var r := vx * t
	var hmax := launch_h + vy * vy / (2.0 * gravity)
	return {"R": r, "H": hmax, "T": t}

func fire() -> void:
	if flying:
		_reset_ball()
	ball.global_position = muzzle_pos()
	ball.freeze = false
	ball.linear_velocity = launch_dir() * speed
	ball.angular_velocity = Vector3(0, 0, -3)
	flying = true
	landed = false
	hit = false
	flight_t = 0.0
	land_timer = 0.0
	max_y = launch_h
	shots += 1
	play_sound("boom")
	play_sound("whoosh")
	_update_ui()

func _reset_ball() -> void:
	ball.freeze = true
	ball.linear_velocity = Vector3.ZERO
	ball.angular_velocity = Vector3.ZERO
	ball.global_position = cannon_pivot.position + launch_dir() * BARREL_LEN
	flying = false
	landed = false
	hit = false
	flight_t = 0.0
	land_timer = 0.0
	_update_ui()

func reset_all() -> void:
	_reset_ball()
	_update_ui()

# ---------------- UI ----------------
func _panel_style() -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = Color(0.97, 0.93, 0.84, 0.96)
	s.corner_radius_top_left = 12
	s.corner_radius_top_right = 12
	s.corner_radius_bottom_left = 12
	s.corner_radius_bottom_right = 12
	s.border_color = Color(0.75, 0.68, 0.55)
	s.set_border_width_all(2)
	s.content_margin_left = 14
	s.content_margin_right = 14
	s.content_margin_top = 12
	s.content_margin_bottom = 12
	return s

func _btn_style(bg: Color) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.corner_radius_top_left = 10
	s.corner_radius_top_right = 10
	s.corner_radius_bottom_left = 10
	s.corner_radius_bottom_right = 10
	s.content_margin_left = 10
	s.content_margin_right = 10
	s.content_margin_top = 8
	s.content_margin_bottom = 8
	return s

func _slider_row(parent: VBoxContainer, title: String, lo: float, hi: float, step: float, value: float) -> HSlider:
	var lab := Label.new()
	lab.text = title
	lab.add_theme_font_size_override("font_size", 17)
	parent.add_child(lab)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 6)
	parent.add_child(row)
	var minus := Button.new()
	minus.text = "−"
	minus.add_theme_font_size_override("font_size", 20)
	minus.custom_minimum_size = Vector2(38, 38)
	row.add_child(minus)
	var s := HSlider.new()
	s.min_value = lo
	s.max_value = hi
	s.step = step
	s.value = value
	s.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	s.custom_minimum_size = Vector2(150, 38)
	row.add_child(s)
	var plus := Button.new()
	plus.text = "+"
	plus.add_theme_font_size_override("font_size", 20)
	plus.custom_minimum_size = Vector2(38, 38)
	row.add_child(plus)
	var val := Label.new()
	val.add_theme_font_size_override("font_size", 16)
	val.custom_minimum_size = Vector2(64, 0)
	row.add_child(val)
	minus.pressed.connect(func() -> void: s.value = s.value - s.step)
	plus.pressed.connect(func() -> void: s.value = s.value + s.step)
	return s

func _build_ui() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(root)

	# Title, top-left
	var title_panel := PanelContainer.new()
	title_panel.set_anchors_preset(Control.PRESET_TOP_LEFT)
	title_panel.position = Vector2(12, 12)
	title_panel.add_theme_stylebox_override("panel", _panel_style())
	root.add_child(title_panel)
	var tv := VBoxContainer.new()
	title_panel.add_child(tv)
	var t1 := Label.new()
	t1.text = "3D Projectile Lab"
	t1.add_theme_font_size_override("font_size", 28)
	tv.add_child(t1)
	var t2 := Label.new()
	t2.text = "Powered by Godot 4.7.2  •  Real 3D physics  •  Kabir is your guide"
	t2.add_theme_font_size_override("font_size", 14)
	tv.add_child(t2)

	# Control panel, right side
	var panel := PanelContainer.new()
	panel.anchor_left = 1.0
	panel.anchor_right = 1.0
	panel.offset_left = -372
	panel.offset_right = -12
	panel.offset_top = 12
	panel.offset_bottom = -12
	panel.add_theme_stylebox_override("panel", _panel_style())
	root.add_child(panel)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	panel.add_child(scroll)
	var vb := VBoxContainer.new()
	vb.custom_minimum_size = Vector2(320, 0)
	vb.add_theme_constant_override("separation", 8)
	scroll.add_child(vb)

	var head := Label.new()
	head.text = "Controls"
	head.add_theme_font_size_override("font_size", 22)
	vb.add_child(head)

	sld_angle = _slider_row(vb, "Launch angle", 5, 85, 1, angle_deg)
	val_angle = (sld_angle.get_parent() as HBoxContainer).get_child(3) as Label
	sld_angle.value_changed.connect(func(v: float) -> void:
		angle_deg = v
		_update_all()
	)
	sld_speed = _slider_row(vb, "Initial speed (m/s)", 5, 40, 1, speed)
	val_speed = (sld_speed.get_parent() as HBoxContainer).get_child(3) as Label
	sld_speed.value_changed.connect(func(v: float) -> void:
		speed = v
		_update_all()
	)
	sld_height = _slider_row(vb, "Launch height (m)", 0, 20, 0.5, launch_h)
	val_height = (sld_height.get_parent() as HBoxContainer).get_child(3) as Label
	sld_height.value_changed.connect(func(v: float) -> void:
		launch_h = v
		_update_all()
	)
	sld_target = _slider_row(vb, "Target distance (m)", 10, 90, 1, target_dist)
	val_target = (sld_target.get_parent() as HBoxContainer).get_child(3) as Label
	sld_target.value_changed.connect(func(v: float) -> void:
		target_dist = v
		_update_all()
	)

	var glab := Label.new()
	glab.text = "Gravity"
	glab.add_theme_font_size_override("font_size", 17)
	vb.add_child(glab)
	var ggrid := GridContainer.new()
	ggrid.columns = 2
	ggrid.add_theme_constant_override("h_separation", 6)
	ggrid.add_theme_constant_override("v_separation", 6)
	vb.add_child(ggrid)
	var ggroup := ButtonGroup.new()
	for gname in ["Earth", "Moon", "Mars", "Jupiter"]:
		var b := Button.new()
		b.text = gname + " " + str(GRAVITIES[gname]) + " m/s²"
		b.toggle_mode = true
		b.button_group = ggroup
		b.add_theme_stylebox_override("normal", _btn_style(Color(0.92, 0.90, 0.84)))
		b.add_theme_stylebox_override("pressed", _btn_style(Color(0.95, 0.55, 0.10)))
		b.add_theme_stylebox_override("hover", _btn_style(Color(0.97, 0.93, 0.84)))
		b.pressed.connect(_on_gravity_pressed.bind(gname))
		ggrid.add_child(b)
		grav_buttons[gname] = b
		if gname == gravity_name:
			b.button_pressed = true

	btn_fire = Button.new()
	btn_fire.text = "🔥  FIRE!"
	btn_fire.add_theme_font_size_override("font_size", 26)
	btn_fire.add_theme_stylebox_override("normal", _btn_style(Color(0.95, 0.35, 0.05)))
	btn_fire.add_theme_stylebox_override("hover", _btn_style(Color(1.0, 0.45, 0.10)))
	btn_fire.add_theme_stylebox_override("pressed", _btn_style(Color(0.80, 0.25, 0.02)))
	btn_fire.add_theme_color_override("font_color", Color(1, 1, 1))
	btn_fire.add_theme_color_override("font_hover_color", Color(1, 1, 1))
	btn_fire.custom_minimum_size = Vector2(0, 58)
	btn_fire.pressed.connect(func() -> void:
		play_sound("click")
		fire()
	)
	vb.add_child(btn_fire)

	var btn_reset := Button.new()
	btn_reset.text = "Reset ball"
	btn_reset.add_theme_font_size_override("font_size", 16)
	btn_reset.add_theme_stylebox_override("normal", _btn_style(Color(0.92, 0.90, 0.84)))
	btn_reset.pressed.connect(func() -> void:
		play_sound("click")
		reset_all()
	)
	vb.add_child(btn_reset)

	lbl_predict = Label.new()
	lbl_predict.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	lbl_predict.add_theme_font_size_override("font_size", 16)
	vb.add_child(lbl_predict)
	lbl_measured = Label.new()
	lbl_measured.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	lbl_measured.add_theme_font_size_override("font_size", 16)
	vb.add_child(lbl_measured)
	lbl_score = Label.new()
	lbl_score.add_theme_font_size_override("font_size", 16)
	vb.add_child(lbl_score)

	var sep := HSeparator.new()
	vb.add_child(sep)
	var opt := HBoxContainer.new()
	opt.add_theme_constant_override("separation", 8)
	vb.add_child(opt)
	btn_sound = Button.new()
	btn_sound.text = "Sound: ON"
	btn_sound.toggle_mode = true
	btn_sound.add_theme_font_size_override("font_size", 15)
	btn_sound.add_theme_stylebox_override("normal", _btn_style(Color(0.92, 0.90, 0.84)))
	btn_sound.pressed.connect(_on_sound_pressed)
	opt.add_child(btn_sound)
	var btn_follow := Button.new()
	btn_follow.text = "Follow ball"
	btn_follow.toggle_mode = true
	btn_follow.add_theme_font_size_override("font_size", 15)
	btn_follow.add_theme_stylebox_override("normal", _btn_style(Color(0.92, 0.90, 0.84)))
	btn_follow.pressed.connect(func() -> void:
		follow_ball = btn_follow.button_pressed
	)
	opt.add_child(btn_follow)

	lbl_tip = Label.new()
	lbl_tip.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	lbl_tip.add_theme_font_size_override("font_size", 15)
	lbl_tip.text = "Tip: 45° gives the longest range on flat ground. Raise the cannon to fly higher and farther!"
	vb.add_child(lbl_tip)

	# Big centre feedback label
	lbl_big = Label.new()
	lbl_big.set_anchors_preset(Control.PRESET_CENTER)
	lbl_big.add_theme_font_size_override("font_size", 44)
	lbl_big.add_theme_color_override("font_color", Color(0.85, 0.15, 0.05))
	lbl_big.visible = false
	root.add_child(lbl_big)

func _on_gravity_pressed(gname: String) -> void:
	gravity_name = gname
	gravity = float(GRAVITIES[gname])
	_apply_gravity()
	play_sound("click")
	_update_all()

func _on_sound_pressed() -> void:
	muted = btn_sound.button_pressed
	btn_sound.text = "Sound: OFF" if muted else "Sound: ON"
	if not muted:
		play_sound("click")

# ---------------- updates ----------------
func _update_all() -> void:
	# Cannon pose
	cannon_pivot.position = Vector3(0, launch_h, 0)
	cannon_pivot.rotation = Vector3(0, 0, deg_to_rad(angle_deg))
	# Pedestal spans from the ground top (y=-0.5) to just under the pivot.
	var ped_h := maxf(launch_h + 0.2, 0.2)
	pedestal.scale = Vector3(1, ped_h, 1)
	pedestal.position = Vector3(0, -0.5 + ped_h / 2.0, 0)
	target_root.position = Vector3(target_dist, 0, 0)
	# Parked ball at the muzzle, ready to fire
	if not flying:
		ball.global_position = cannon_pivot.position + launch_dir() * BARREL_LEN
	# Predicted arc dots (analytic trajectory from (0, h, 0))
	var p := predicted()
	var a := deg_to_rad(angle_deg)
	var vx := speed * cos(a)
	var vy := speed * sin(a)
	var t_total: float = p["T"]
	while arc_dots.size() < 24:
		var dot := _sphere(0.18, _mat(Color(0.15, 0.25, 0.85), 0.4), Vector3.ZERO, self)
		arc_dots.append(dot)
	for i in range(24):
		var t := t_total * float(i) / 23.0
		var pos := Vector3(vx * t, launch_h + vy * t - 0.5 * gravity * t * t, 0)
		arc_dots[i].position = pos
		arc_dots[i].visible = true
	_update_ui()

func _update_ui() -> void:
	var p := predicted()
	val_angle.text = "%d°" % int(angle_deg)
	val_speed.text = "%d m/s" % int(speed)
	val_height.text = "%.1f m" % launch_h
	val_target.text = "%d m" % int(target_dist)
	lbl_predict.text = "Predicted (no air drag):\nRange %.1f m  •  Max height %.1f m  •  Time %.2f s" % [p["R"], p["H"], p["T"]]
	if landed:
		lbl_measured.text = "Measured: landed at %.1f m  •  Max height %.1f m  •  Time %.2f s" % [landed_x, max_y, flight_t]
	else:
		lbl_measured.text = "Measured: fire the cannon!"
	lbl_score.text = "Score %d  •  Shots %d  •  Hits %d  •  Gravity: %s (%.2f m/s²)" % [score, shots, hits, gravity_name, gravity]

func _show_big(text: String, color: Color) -> void:
	lbl_big.text = text
	lbl_big.add_theme_color_override("font_color", color)
	lbl_big.visible = true
	lbl_big.modulate = Color(1, 1, 1, 1)
	var tw := create_tween()
	tw.tween_interval(1.6)
	tw.tween_property(lbl_big, "modulate:a", 0.0, 0.5)
	tw.tween_callback(func() -> void: lbl_big.visible = false)

# ---------------- collisions ----------------
func _on_ball_body_entered(body: Node) -> void:
	if not flying or landed:
		return
	var kind := str(body.get_meta("kind")) if body.has_meta("kind") else ""
	if kind == "ground":
		_register_landing()
	elif kind == "target":
		_register_hit()

func _on_target_area_body_entered(body: Node3D) -> void:
	if body == ball and flying and not hit:
		_register_hit()

func _register_landing() -> void:
	landed = true
	landed_x = ball.global_position.x
	land_marker.position = Vector3(landed_x, -0.2, 0)
	play_sound("thud")
	dust.global_position = Vector3(landed_x, -0.3, 0)
	dust.restart()
	dust.emitting = true
	var d := absf(landed_x - target_dist)
	if d <= 2.5:
		_register_hit()
	elif d <= 6.0:
		lbl_tip.text = "So close! Landed at %.1f m — the target is at %.1f m. Nudge the speed a little." % [landed_x, target_dist]
	else:
		lbl_tip.text = "It landed at %.1f m. The target is at %.1f m — change the angle or speed." % [landed_x, target_dist]
	_update_ui()

func _register_hit() -> void:
	if hit:
		return
	hit = true
	hits += 1
	score += 100
	play_sound("chime")
	confetti.global_position = Vector3(target_dist, 3.0, 0)
	confetti.restart()
	confetti.emitting = true
	kabir_cheer = 2.0
	lbl_tip.text = "Bullseye! Kabir is cheering — +100 points!"
	_show_big("HIT!  +100", Color(0.10, 0.55, 0.15))
	_update_ui()

# ---------------- frame loop ----------------
func _process(delta: float) -> void:
	elapsed += delta
	# clouds drift
	for c in clouds:
		c.position.x += 0.6 * delta
		if c.position.x > 160:
			c.position.x = -40
	# Kabir idle bob / cheer / wave
	if kabir_cheer > 0:
		kabir_cheer -= delta
		kabir.position.y = -0.5 + absf(sin(elapsed * 10.0)) * 0.45
		kabir_arm_r.rotation.z = -2.4 + sin(elapsed * 9.0) * 0.35
	else:
		kabir.position.y = -0.5 + 0.05 * sin(elapsed * 2.0)
		kabir_arm_r.rotation.z = -0.15 + 0.08 * sin(elapsed * 1.5)
	# flight tracking
	if flying and not landed:
		flight_t += delta
		max_y = maxf(max_y, ball.global_position.y)
		# Safety net: virtual ground at the centre plane y=0 for shots that
		# fly past the physical field (e.g. Moon gravity, range > 460 m).
		if ball.global_position.y <= 0.05 and ball.linear_velocity.y < 0.0:
			_register_landing()
		elif ball.global_position.y < -5.0:
			_register_landing()
	if flying and landed:
		land_timer += delta
		if land_timer > 3.5:
			ball.freeze = true
			flying = false
	# camera
	if follow_ball and flying:
		var want := ball.global_position + Vector3(-8, 9, 20)
		cam.position = cam.position.lerp(want, 1.0 - exp(-3.0 * delta))
		cam.look_at(ball.global_position, Vector3.UP)
	elif not follow_ball:
		var home := Vector3(2, 14, 34)
		if cam.position.distance_to(home) > 0.1:
			cam.position = cam.position.lerp(home, 1.0 - exp(-2.0 * delta))
			cam.look_at(Vector3(26, 4, 0), Vector3.UP)
	# autotest
	if autotest:
		autotest_timer += delta
		if autotest_stage == 0 and autotest_timer > 1.0:
			fire()
			autotest_stage = 1
			autotest_timer = 0.0
		elif autotest_stage == 1 and (landed or autotest_timer > 15.0):
			autotest_stage = 2
			autotest_timer = 0.0
		elif autotest_stage == 2 and autotest_timer > 0.5:
			var p := predicted()
			print("AUTOTEST h=%.1f predicted_R=%.2f predicted_H=%.2f predicted_T=%.2f measured_R=%.2f measured_H=%.2f measured_T=%.2f shots=%d" % [launch_h, p["R"], p["H"], p["T"], landed_x, max_y, flight_t, shots])
			get_tree().quit()
