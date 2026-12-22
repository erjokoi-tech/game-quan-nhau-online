import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { footstep } from "./audio";
import { Bike, Camera, ChefHat, Eye, Footprints, Hand, Home, LayoutGrid, Map as MapIcon, Mic, Moon, Navigation, Orbit, RefreshCw, Sun, Sunset, TrafficCone, UserRound, Users, UtensilsCrossed, X, Zap } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  CITY_RADIUS, CROSS_ROAD_X, MAIN_ROAD_Z, ROAD_SPACING, ROAD_WIDTH,
  blockBuildings, cityPois, collideCity, diagonalAngle, districtName,
  formatDistance, getCitySettings, hasRiver, riverZAt, roadX, roadZ,
  rngFrom, hashSeed, streetNameEW, streetNameNS, subscribeCitySettings,
  updateCitySettings, type CityDensity, type CityQuality,
} from "./cityGen";

export interface TableOverlay {
  id: number;
  ariaLabel: string;
  highlight: boolean;
  urgent: boolean;
  attention?: "order" | "ready" | "urgent" | "request" | null;
  content: ReactNode;
}

export interface SceneTable {
  id: number;
  customer: { seed: number; stage: "order" | "request" } | null;
}

export interface SceneCharacter {
  gender: "nam" | "nu";
  hair: number;
  skin: number;
  outfit: number;
}

const HAIR = ["#201612", "#4a2c14", "#8a5a2b", "#2b4a8a"];
const SKIN = ["#f2c79b", "#e0a878", "#b97a4e"];
const OUTFIT = ["#1e7fd9", "#e5484d", "#2f9e5f", "#ffb340"];
const SHIRTS = ["#c94f42", "#3d8b5f", "#d9a03c", "#6d5bb0", "#2f6fb4", "#c9749b", "#8a8f98", "#4a6b8a"];

/** Vị trí tối đa 8 bàn trên vỉa hè (mét): 3 hàng, quán lớn mở thêm bàn. */
const TABLE_POS: Array<[number, number]> = [
  [-3.6, -1.15], [0, -1.3], [3.6, -1.15],
  [-3.6, 1.15], [0, 1.3], [3.6, 1.15],
  [-1.85, 3.45], [1.85, 3.45],
];

/** Bố cục bàn riêng từng cảnh quán chủ chọn (view khác nhau thật trong 3D). */
const TABLE_LAYOUTS: Record<string, Array<[number, number]>> = {
  "hem-saigon": [[-2.6,-2.2],[1.4,-2.3],[-2.7,-0.2],[1.5,-0.1],[-2.6,1.9],[1.4,2.0],[-0.7,3.9],[2.6,3.8]],
  "goc-nga-tu": TABLE_POS,
  "ven-song": [[-5.6,-0.7],[-3.4,-0.5],[-1.2,-0.7],[1.0,-0.5],[3.2,-0.7],[5.4,-0.5],[-2.3,1.8],[2.1,1.8]],
  "pho-co-hoi-an": [[-4.2,-2.0],[0,-2.5],[4.2,-2.0],[-4.6,0.6],[4.6,0.6],[-3.2,2.9],[0,3.3],[3.2,2.9]],
  "san-vuon": [[-4.8,-1.8],[-1.4,-2.5],[2.4,-1.9],[5.0,0.2],[-3.4,1.2],[0.4,0.9],[3.6,2.6],[-1.2,3.6]],
  "rooftop": [[-5.4,2.6],[-3.2,2.8],[-1.0,2.6],[1.2,2.8],[3.4,2.6],[5.6,2.8],[-2.2,-0.6],[2.4,-0.6]],
  "oc-ven-bien": [[-5.2,-1.6],[-2.6,-1.8],[0,-1.6],[2.6,-1.8],[5.2,-1.6],[-3.9,1.5],[0,1.7],[3.9,1.5]],
  "nha-hang-gia-dinh": [[-4.4,-2.1],[-1.5,-2.2],[1.5,-2.2],[4.4,-2.1],[-4.4,0.9],[-1.5,1.0],[1.5,1.0],[4.4,0.9]],
};
export function tablePosFor(visual?: SceneVisual | null): Array<[number, number]> {
  const base = TABLE_LAYOUTS[visual?.styleId ?? ""] ?? TABLE_POS;
  if (visual?.layoutMode === "inside") {
    // Thu bàn vào trong ranh giới: kéo về phía quán, chừa lối đi bộ.
    return base.map(([x, z]) => [x * 0.92, z - 0.85] as [number, number]);
  }
  if (visual?.layoutMode === "sidewalk") {
    return base.map(([x, z]) => [x, z + 0.75] as [number, number]);
  }
  return base;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, roughness = 0.88, metalness = 0): THREE.MeshStandardMaterial {
  // Trầm màu mọi vật liệu: kéo 22% về xám ấm, bề mặt lì, bớt nhựa/AI.
  const base = new THREE.Color(color);
  const lum = 0.2126 * base.r + 0.7152 * base.g + 0.0722 * base.b;
  base.lerp(new THREE.Color(lum * 1.04, lum * 0.98, lum * 0.88), 0.22);
  color = `#${base.getHexString()}`;
  const key = `${color}|${roughness}|${metalness}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    matCache.set(key, m);
  }
  return m;
}

function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0, rounded = 0): THREE.Mesh {
  const geo = rounded > 0 ? new RoundedBoxGeometry(w, h, d, 2, rounded) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cyl(rt: number, rb: number, h: number, material: THREE.Material, x = 0, y = 0, z = 0, seg = 14): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function ball(r: number, material: THREE.Material, x = 0, y = 0, z = 0, sy = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), material);
  mesh.position.set(x, y, z);
  mesh.scale.y = sy;
  mesh.castShadow = true;
  return mesh;
}

/** Tay/chân dạng ống bo tròn nối hai điểm. */
function limb(from: THREE.Vector3, to: THREE.Vector3, r: number, material: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), 4, 10), material);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export type UniformTheme = "classic" | "aodai" | "dress" | "vest" | "vip";
interface PersonOpts {
  skin: string; hair: string; shirt: string; pants?: string;
  longHair?: boolean; apron?: boolean; seated?: boolean; grayHair?: boolean; bun?: boolean;
  /** Đồng phục nhân viên trưởng thành, gợi cảm vừa phải (quán 21+). */
  uniform?: UniformTheme;
  female?: boolean;
  nameTag?: boolean;
  /** Vòng ngực đầy đặn hơn (0–1) cho phục vụ VIP nữ trưởng thành, vẫn kín đáo. */
  bust?: number;
  /** Trang điểm/trang sức/tóc sóng glamorous cho phục vụ VIP. */
  glam?: boolean;
}

/** Khớp nhân vật để đi bộ như người thật: đùi/gối/cổ chân, vai/khuỷu, thân, đầu. */
interface PersonRig {
  body: THREE.Group; torso: THREE.Group; head: THREE.Group;
  thighL: THREE.Group; thighR: THREE.Group; shinL: THREE.Group; shinR: THREE.Group;
  footL: THREE.Group; footR: THREE.Group;
  armL: THREE.Group; armR: THREE.Group; foreL: THREE.Group; foreR: THREE.Group;
  base: Record<string, number>;
  seated: boolean;
  eyeL: THREE.Mesh; eyeR: THREE.Mesh;
  propPhone: THREE.Group; propGlass: THREE.Group; propChopsticks: THREE.Group;
}

/** Người tỉ lệ tự nhiên, mặt tối giản tránh uncanny. Gốc tọa độ ở mặt đất dưới chân/ghế. */
function buildPerson(o: PersonOpts): THREE.Group {
  const p = new THREE.Group();
  const skin = mat(o.skin, 0.6);
  const hairM = mat(o.grayHair ? "#b8b4ac" : o.hair, 0.85);
  const shirt = mat(o.shirt, 0.8);
  const pants = mat(o.pants ?? "#333c4d", 0.85);
  const female = o.female ?? !!(o.longHair || o.bun);
  const uniform = o.uniform ?? "classic";
  const hipY = o.seated ? 0.42 : 0.88;
  const shoulderY = hipY + 0.52;
  const headY = shoulderY + 0.27;
  const body = new THREE.Group();
  p.add(body);
  const torsoG = new THREE.Group();
  torsoG.position.y = hipY;
  body.add(torsoG);
  const ty = (y: number) => y - hipY;

  // thân: áo ôm vừa, eo thon hơn khi mặc đồng phục nữ
  const bust = female ? Math.max(0, Math.min(1, o.bust ?? (uniform === "vip" ? 0.75 : uniform === "dress" ? 0.45 : 0))) : 0;
  const waist = female && uniform !== "classic" ? 0.145 - bust * 0.012 : 0.17;
  const torso = cyl(0.155 + bust * 0.018, waist, 0.56, shirt, 0, ty(hipY + 0.27), 0, 16);
  torso.scale.z = 0.72 + bust * 0.1;
  torsoG.add(torso);
  torsoG.add(ball(0.17, shirt, 0, ty(shoulderY - 0.02), 0, 0.62)); // vai
  if (female && bust > 0) {
    // vòng ngực đầy đặn, đầm ôm nâng dáng — trưởng thành, gợi cảm, không hở hang
    for (const s of [-1, 1]) {
      const b = ball(0.062 + bust * 0.038, shirt, s * (0.062 + bust * 0.012), ty(shoulderY - 0.17), 0.088 + bust * 0.028, 1.12);
      b.scale.x = 0.92;
      torsoG.add(b);
    }
    // hông cong nhẹ cân với vòng ngực
    const hips = ball(0.165 + bust * 0.02, shirt, 0, ty(hipY + 0.02), 0, 0.72);
    hips.scale.z = 0.78;
    torsoG.add(hips);
  }
  if (female && (uniform === "dress" || uniform === "vip" || uniform === "aodai")) {
    // cổ áo chữ V thanh lịch vừa phải + điểm nhấn eo, không hở hang
    const neckline = ball(0.075 + bust * 0.012, skin, 0, ty(shoulderY - 0.085), 0.1 + bust * 0.02, 0.85);
    neckline.scale.x = 0.78;
    torsoG.add(neckline);
    const belt = cyl(waist + 0.012, waist + 0.012, 0.055, mat(uniform === "vip" ? "#d4af37" : "#2a2420", 0.45, 0.35), 0, ty(hipY + 0.1), 0, 16);
    belt.scale.z = 0.74;
    torsoG.add(belt);
    if (o.glam) {
      // dây chuyền vàng + mặt dây nhỏ
      const necklace = new THREE.Mesh(
        new THREE.TorusGeometry(0.062, 0.007, 8, 24),
        mat("#d4af37", 0.3, 0.85),
      );
      necklace.position.set(0, ty(shoulderY - 0.1), 0.085 + bust * 0.015);
      necklace.rotation.x = 1.15;
      torsoG.add(necklace);
      torsoG.add(ball(0.016, mat("#d4af37", 0.3, 0.85), 0, ty(shoulderY - 0.16), 0.128 + bust * 0.02));
    }
  }
  if (!female && (uniform === "vest" || uniform === "vip")) {
    // áo sơ mi + gile ôm, nơ cổ, tay áo xắn (cẳng tay da)
    torsoG.add(box(0.13, 0.34, 0.03, mat("#f2ead8", 0.85), 0, ty(hipY + 0.32), 0.125, 0.01));
    torsoG.add(box(0.09, 0.045, 0.035, mat(uniform === "vip" ? "#d4af37" : "#8a3a30", 0.6), 0, ty(shoulderY - 0.03), 0.135));
    if (o.glam) {
      // khăn túi ngực vàng + vai rộng lịch lãm cho phục vụ VIP nam
      torsoG.add(box(0.055, 0.04, 0.015, mat("#d4af37", 0.5, 0.5), -0.1, ty(shoulderY - 0.13), 0.125));
      const shoulders = ball(0.19, shirt, 0, ty(shoulderY - 0.03), 0, 0.55);
      shoulders.scale.z = 0.7;
      torsoG.add(shoulders);
    }
  }
  if (o.apron && uniform === "classic") {
    const apron = box(0.34, 0.52, 0.03, mat("#e8dcc4", 0.9), 0, ty(hipY + 0.2), 0.135, 0.01);
    apron.rotation.x = 0.06;
    torsoG.add(apron);
    torsoG.add(box(0.34, 0.05, 0.035, mat("#c9b18c", 0.9), 0, ty(hipY + 0.44), 0.13));
  }
  if (o.nameTag || uniform !== "classic") {
    torsoG.add(box(0.09, 0.035, 0.012, mat("#f5ead6", 0.4), 0.09, ty(shoulderY - 0.14), 0.128));
  }
  // váy / tà áo dài cách tân (xẻ tà vừa phải, chân vẫn kín đáo)
  if (female && (uniform === "dress" || uniform === "vip")) {
    const skirt = cyl(0.17 + bust * 0.015, 0.26 + bust * 0.02, 0.44, shirt, 0, ty(hipY - 0.08), 0, 18);
    skirt.scale.z = 0.8;
    body.add(skirt);
    // xẻ tà vừa phải khoe chân thon + giày cao gót, vẫn lịch sự
    const slit = box(0.055, 0.34, 0.02, skin, 0.135, ty(hipY - 0.17), 0.155);
    slit.rotation.z = -0.2;
    body.add(slit);
    if (o.glam) {
      // viền vàng gấu váy + nơ eo sau
      const hem = cyl(0.265 + bust * 0.02, 0.27 + bust * 0.02, 0.035, mat("#d4af37", 0.4, 0.6), 0, ty(hipY - 0.285), 0, 18);
      hem.scale.z = 0.8;
      body.add(hem);
    }
  }
  if (female && uniform === "aodai") {
    const tunic = cyl(0.16, 0.21, 0.72, shirt, 0, ty(hipY - 0.05), 0, 16);
    tunic.scale.z = 0.74;
    body.add(tunic);
    body.add(box(0.3, 0.05, 0.02, mat("#f5ead6", 0.7), 0, ty(hipY - 0.38), 0.13));
  }
  // đầu (nhóm riêng để giữ ổn định khi đi)
  const headG = new THREE.Group();
  headG.position.y = shoulderY + 0.02;
  body.add(headG);
  const hy = (y: number) => y - (shoulderY + 0.02);
  headG.add(cyl(0.05, 0.055, 0.1, skin, 0, hy(shoulderY + 0.08), 0));
  headG.add(ball(0.135, skin, 0, hy(headY), 0, 1.14));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.142, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), hairM);
  cap.position.set(0, hy(headY + 0.018), -0.012);
  cap.scale.y = 1.12;
  cap.castShadow = true;
  headG.add(cap);
  if (o.longHair) headG.add(box(0.24, 0.52, 0.09, hairM, 0, hy(headY - 0.24), -0.115, 0.04));
  if (o.glam && female) {
    // tóc sóng dài hai bên vai + má hồng nhẹ + môi đỏ quyến rũ
    for (const s of [-1, 1]) {
      const wave = box(0.07, 0.42, 0.08, hairM, s * 0.145, hy(headY - 0.2), -0.02, 0.03);
      wave.rotation.z = s * 0.1;
      headG.add(wave);
      const blush = ball(0.026, mat("#e88aa8", 0.7), s * 0.085, hy(headY - 0.045), 0.105, 0.7);
      blush.scale.z = 0.45;
      headG.add(blush);
    }
  }
  if (o.bun) headG.add(ball(0.075, hairM, 0, hy(headY + 0.15), -0.09));
  const eyeM = mat("#241a14", 0.5);
  const eyeL = ball(0.013, eyeM, -0.048, hy(headY + 0.01), 0.128);
  const eyeR = ball(0.013, eyeM, 0.048, hy(headY + 0.01), 0.128);
  headG.add(eyeL); headG.add(eyeR);
  headG.add(ball(0.016, skin, 0, hy(headY - 0.035), 0.138));
  headG.add(box(0.05, 0.01, 0.01, mat(female && uniform !== "classic" ? "#c94f6d" : "#9c5a4a", 0.6), 0, hy(headY - 0.085), 0.126));
  if (female && uniform !== "classic") {
    headG.add(ball(0.02, mat("#d4af37", 0.35, 0.7), -0.135, hy(headY - 0.06), 0.02));
    headG.add(ball(0.02, mat("#d4af37", 0.35, 0.7), 0.135, hy(headY - 0.06), 0.02));
  }

  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const bareLegs = female && (uniform === "dress" || uniform === "vip");
  const legMat = bareLegs ? skin : uniform === "aodai" && female ? mat("#f2ead8", 0.85) : pants;
  const makeLeg = (s: number) => {
    const thigh = new THREE.Group();
    thigh.position.set(s * 0.1, hipY, 0.01);
    thigh.add(limb(v(0, 0, 0), v(s * 0.015, -0.42, 0.005), bareLegs ? 0.058 : 0.072, legMat));
    const shin = new THREE.Group();
    shin.position.set(s * 0.015, -0.42, 0.005);
    shin.add(limb(v(0, 0, 0), v(s * 0.005, -0.4, 0.01), bareLegs ? 0.045 : 0.056, legMat));
    const foot = new THREE.Group();
    foot.position.set(s * 0.005, -0.42, 0.01);
    if (bareLegs) {
      // giày cao gót thanh lịch
      const shoe = box(0.075, 0.035, 0.21, mat("#2a2420", 0.35), 0, -0.015, 0.055, 0.012);
      shoe.rotation.x = 0.18;
      foot.add(shoe);
      foot.add(cyl(0.014, 0.018, 0.07, mat("#2a2420", 0.35), 0, -0.05, -0.035, 8));
    } else {
      foot.add(box(0.095, 0.05, 0.24, mat("#2a2420", 0.7), 0, -0.02, 0.06, 0.015));
    }
    shin.add(foot);
    thigh.add(shin);
    body.add(thigh);
    return { thigh, shin, foot };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  const makeArm = (s: number) => {
    const arm = new THREE.Group();
    arm.position.set(s * 0.2, shoulderY - 0.04, 0);
    arm.add(limb(v(0, 0, 0), v(s * 0.055, -0.27, 0.03), 0.053, shirt));
    const fore = new THREE.Group();
    fore.position.set(s * 0.055, -0.27, 0.03);
    fore.add(limb(v(0, 0, 0), v(-s * 0.015, -0.25, 0.045), 0.044, skin));
    fore.add(ball(0.045, skin, -s * 0.015, -0.27, 0.05, 1.15));
    arm.add(fore);
    body.add(arm);
    return { arm, fore };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  if (o.seated) {
    for (const leg of [legL, legR]) {
      leg.thigh.rotation.x = -1.42;
      leg.shin.rotation.x = 1.38;
      leg.foot.rotation.x = 0.04;
    }
    armL.arm.rotation.x = -0.55; armR.arm.rotation.x = -0.55;
    armL.fore.rotation.x = -0.45; armR.fore.rotation.x = -0.45;
  } else {
    armL.arm.rotation.z = 0.1; armR.arm.rotation.z = -0.1;
    armL.fore.rotation.x = -0.18; armR.fore.rotation.x = -0.18;
  }
  // đạo cụ cầm tay: điện thoại / ly / đũa — chỉ hiện khi hành vi tương ứng
  const propPhone = new THREE.Group();
  propPhone.add(box(0.075, 0.14, 0.014, mat("#1d2026", 0.35), 0, 0, 0, 0.008));
  propPhone.add(box(0.064, 0.125, 0.004, mat("#9fd8ff", 0.25), 0, 0, 0.009));
  propPhone.position.set(0.015, -0.3, 0.07);
  propPhone.rotation.x = -0.5;
  propPhone.visible = false;
  armR.fore.add(propPhone);
  const propGlass = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#f5c04a", transparent: true, opacity: 0.75, roughness: 0.2,
  });
  propGlass.add(cyl(0.032, 0.026, 0.09, glassMat, 0, 0.045, 0, 12));
  propGlass.add(cyl(0.034, 0.034, 0.02, mat("#fff6e0", 0.7), 0, 0.095, 0, 12));
  propGlass.position.set(0.015, -0.3, 0.06);
  propGlass.visible = false;
  armR.fore.add(propGlass);
  const propChopsticks = new THREE.Group();
  for (const dx of [-0.012, 0.012]) {
    const stick = cyl(0.004, 0.0025, 0.24, mat("#8a5a2e", 0.7), dx, 0.05, 0.05, 6);
    stick.rotation.x = 1.05;
    propChopsticks.add(stick);
  }
  propChopsticks.position.set(0.015, -0.29, 0.05);
  propChopsticks.visible = false;
  armR.fore.add(propChopsticks);

  const rig: PersonRig = {
    body, torso: torsoG, head: headG,
    thighL: legL.thigh, thighR: legR.thigh, shinL: legL.shin, shinR: legR.shin,
    footL: legL.foot, footR: legR.foot,
    armL: armL.arm, armR: armR.arm, foreL: armL.fore, foreR: armR.fore,
    base: {}, seated: !!o.seated,
    eyeL, eyeR, propPhone, propGlass, propChopsticks,
  };
  for (const [k, g] of Object.entries(rig)) {
    if (g instanceof THREE.Group) {
      rig.base[`${k}x`] = g.rotation.x;
      rig.base[`${k}z`] = g.rotation.z;
    }
  }
  p.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      const geo = mesh.geometry as THREE.BufferGeometry;
      const pos = geo.attributes.position;
      // chi tiết nhỏ (mắt, tay, phụ kiện) không đổ bóng
      if (pos && pos.count < 120) mesh.castShadow = false;
    }
  });
  torso.castShadow = true;
  p.userData.rig = rig;
  p.userData.ambient = {
    phase: Math.random() * Math.PI * 2,
    tempo: 0.82 + Math.random() * 0.45,
    behavior: "talk",
    until: 0,
    lookYaw: (Math.random() - 0.5) * 0.7,
    blinkAt: 1 + Math.random() * 4,
  };
  p.userData.walkPhase = Math.random() * Math.PI * 2;
  p.userData.stepSide = 0;
  return p;
}

/**
 * Dáng đi người thật: bước chân luân phiên, gối/cổ chân gập, tay vung ngược
 * chân, thân nhún + lắc hông nhẹ, đầu giữ ổn định. Nhịp bước khớp tốc độ
 * (sải ~0,65 m/bước) nên chân không trượt. Trả true khi chân chạm đất.
 */
function animateWalk(
  group: THREE.Group, dt: number, speed: number,
  opts: { tray?: boolean; elderly?: boolean; run?: boolean; wave?: boolean } = {},
): boolean {
  const rig = group.userData.rig as PersonRig | undefined;
  if (!rig || rig.seated) return false;
  const stride = opts.elderly ? 0.45 : opts.run ? 0.95 : 0.65;
  const prev = group.userData.walkPhase as number;
  const phase = prev + (dt * Math.max(0, speed) / stride) * Math.PI;
  group.userData.walkPhase = phase;
  const amp = Math.min(0.78, 0.22 + speed * (opts.elderly ? 0.16 : 0.24));
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  rig.thighL.rotation.x = -s * amp;
  rig.thighR.rotation.x = s * amp;
  rig.shinL.rotation.x = Math.max(0, c) * amp * 1.15 + 0.04;
  rig.shinR.rotation.x = Math.max(0, -c) * amp * 1.15 + 0.04;
  // cổ chân: gót chạm đất rồi lăn tới mũi chân
  rig.footL.rotation.x = -s * 0.32 - Math.max(0, -c) * 0.18;
  rig.footR.rotation.x = s * 0.32 - Math.max(0, c) * 0.18;
  if (opts.tray) {
    // tay phải giữ khay ngang vai, tay trái vung nhẹ
    rig.armR.rotation.x += (-1.02 - rig.armR.rotation.x) * Math.min(1, dt * 8);
    rig.foreR.rotation.x += (-0.32 - rig.foreR.rotation.x) * Math.min(1, dt * 8);
    rig.armL.rotation.x = s * amp * 0.45;
    rig.foreL.rotation.x = -0.3 - Math.max(0, s) * 0.25;
  } else if (opts.wave) {
    rig.armR.rotation.z = -2.5 + Math.sin(phase * 3.2) * 0.35;
    rig.armR.rotation.x = -0.25;
    rig.foreR.rotation.x = -0.25 + Math.sin(phase * 3.2) * 0.3;
    rig.armL.rotation.x = s * amp * 0.6;
    rig.foreL.rotation.x = -0.28;
  } else {
    rig.armL.rotation.x = s * amp * 0.72;
    rig.armR.rotation.x = -s * amp * 0.72;
    rig.armR.rotation.z = -0.1;
    rig.foreL.rotation.x = -0.32 - Math.max(0, s) * 0.3;
    rig.foreR.rotation.x = -0.32 - Math.max(0, -s) * 0.3;
  }
  rig.body.position.y = Math.abs(c) * 0.032 * Math.min(1.4, speed);
  rig.body.rotation.z = s * 0.045;
  rig.torso.rotation.y = s * 0.07;
  rig.torso.rotation.x = opts.elderly ? 0.09 : speed > 3 ? 0.1 : 0.03;
  rig.head.rotation.z = -s * 0.035;
  rig.head.rotation.y = -s * 0.05;
  const stepped = Math.floor(phase / Math.PI) !== Math.floor(prev / Math.PI);
  if (stepped) group.userData.stepSide = ((group.userData.stepSide as number) + 1) % 2;
  return stepped;
}

type AmbientBehavior =
  | "talk" | "eat" | "drink" | "toast" | "laugh" | "phone" | "menu" | "call"
  | "wipe" | "fan" | "scratch" | "hip" | "look" | "hair" | "grill" | "rao" | "shop";
interface AmbientState {
  phase: number; tempo: number; behavior: AmbientBehavior;
  until: number; lookYaw: number; blinkAt: number;
}
export interface IdleOpts {
  sway?: boolean;
  /** Hành vi ép theo vai (chú Ba nướng, cô Tư rao, cô Sáu bán hàng). */
  behavior?: AmbientBehavior;
  /** Cả bàn cùng DÔ. */
  toast?: boolean;
  /** Hướng nhìn lệch so với hướng mặt (rad) — nhìn bạn cùng bàn/người nói. */
  lookYaw?: number;
}

const SEATED_BEHAVIORS: AmbientBehavior[] = [
  "talk", "talk", "eat", "eat", "drink", "laugh", "phone", "menu", "talk", "wipe", "call",
];
const STANDING_BEHAVIORS: AmbientBehavior[] = [
  "talk", "look", "phone", "fan", "hip", "scratch", "hair", "talk", "drink",
];

/**
 * Sinh hoạt tự nhiên khi đứng/ngồi: thở, dồn trọng lượng, quay đầu nhìn,
 * chớp mắt, và một hành vi ngẫu nhiên đổi mỗi 2,5–6 giây (ăn đũa, nâng ly,
 * DÔ, cười gật, xem điện thoại, quạt, gãi đầu, chống hông...). Mỗi người có
 * pha/nhịp riêng nên không ai cử động đồng bộ. Mọi khớp lerp về đích cho mượt.
 */
function animateIdle(
  group: THREE.Group, t: number, dt: number,
  swayOrOpts: boolean | IdleOpts = false,
) {
  const rig = group.userData.rig as PersonRig | undefined;
  if (!rig) return;
  const opts: IdleOpts = typeof swayOrOpts === "boolean" ? { sway: swayOrOpts } : swayOrOpts;
  const amb = group.userData.ambient as AmbientState | undefined;
  const phase = amb?.phase ?? 0;
  const tempo = amb?.tempo ?? 1;
  const lt = t * tempo + phase;
  const k = Math.min(1, dt * 5.5);
  const lerp = (g: THREE.Group, axis: "x" | "y" | "z", target: number) => {
    g.rotation[axis] += (target - g.rotation[axis]) * k;
  };
  const base = (key: string) => rig.base[key] ?? 0;

  // đổi hành vi theo chu kỳ riêng
  if (amb && !opts.behavior && !opts.toast && t > amb.until) {
    const pool = rig.seated ? SEATED_BEHAVIORS : STANDING_BEHAVIORS;
    let next = pool[Math.floor(Math.random() * pool.length)] ?? "talk";
    if (next === amb.behavior) next = pool[Math.floor(Math.random() * pool.length)] ?? "talk";
    amb.behavior = next;
    amb.until = t + 2.5 + Math.random() * 3.5;
    amb.lookYaw = (Math.random() - 0.5) * 0.85;
  }
  const behavior: AmbientBehavior = opts.toast ? "toast" : (opts.behavior ?? amb?.behavior ?? "talk");
  const lookYaw = opts.lookYaw ?? amb?.lookYaw ?? 0;

  // chớp mắt
  if (amb) {
    const blink = Math.abs(((lt % (amb.blinkAt + 3)) - amb.blinkAt)) < 0.07;
    const eyeScale = blink ? 0.12 : 1;
    rig.eyeL.scale.y += (eyeScale - rig.eyeL.scale.y) * Math.min(1, dt * 30);
    rig.eyeR.scale.y = rig.eyeL.scale.y;
  }

  // chân về tư thế gốc (ngồi: đùi ngang, gối gập; đứng: thẳng, hơi chùng một bên)
  lerp(rig.thighL, "x", base("thighLx")); lerp(rig.thighR, "x", base("thighRx"));
  lerp(rig.shinL, "x", base("shinLx") + (rig.seated ? Math.sin(lt * 1.7) * 0.03 : 0));
  lerp(rig.shinR, "x", base("shinRx") + (rig.seated ? Math.cos(lt * 1.5) * 0.03 : 0.02));
  lerp(rig.footL, "x", base("footLx") + (rig.seated ? Math.sin(lt * 2.3) * 0.05 : 0));
  lerp(rig.footR, "x", base("footRx"));

  // thân: thở + dồn trọng lượng + nghiêng theo hành vi
  const breathe = Math.sin(lt * 1.55) * 0.014;
  let torsoX = breathe + (rig.seated ? 0.05 : 0.015);
  let torsoY = Math.sin(lt * 0.42) * 0.06 + lookYaw * 0.22;
  let bodyZ = Math.sin(lt * 0.55) * (rig.seated ? 0.012 : 0.028);
  let bodyY = Math.sin(lt * 1.55) * 0.004;
  let headX = Math.sin(lt * 0.8) * 0.03;
  let headY = lookYaw + Math.sin(lt * 0.5) * 0.09;
  let headZ = Math.sin(lt * 0.65) * 0.03;

  // tay mặc định: không bao giờ thẳng đơ — khuỷu gập nhẹ, đung đưa lệch pha
  let armLx = base("armLx") + Math.sin(lt * 1.1) * 0.05;
  let armRx = base("armRx") + Math.cos(lt * 1.0) * 0.05;
  let armLz = base("armLz") + 0.04 + Math.sin(lt * 0.9) * 0.02;
  let armRz = base("armRz") - 0.04 - Math.cos(lt * 0.85) * 0.02;
  let foreLx = base("foreLx") - 0.12 + Math.sin(lt * 1.3) * 0.06;
  let foreRx = base("foreRx") - 0.12 + Math.cos(lt * 1.2) * 0.06;

  const gesture = Math.sin(lt * 2.6);
  const gesture2 = Math.sin(lt * 2.6 + 1.4);
  switch (behavior) {
    case "talk":
      armRx = base("armRx") - 0.32 + gesture * 0.16;
      foreRx = -0.75 + gesture2 * 0.28;
      armLx = base("armLx") - 0.18 + gesture2 * 0.1;
      foreLx = -0.55 + gesture * 0.18;
      headX += Math.abs(Math.sin(lt * 2.6)) * 0.045; // gật theo lời nói
      torsoX += 0.03;
      break;
    case "eat": {
      const bite = Math.max(0, Math.sin(lt * 1.9)); // gắp -> đưa lên miệng
      armRx = base("armRx") - 0.35 - bite * 0.35;
      foreRx = -0.55 - bite * 0.95;
      headX += 0.1 + bite * 0.12;
      torsoX += 0.07;
      armLx = base("armLx") - 0.4;
      foreLx = -0.6;
      break;
    }
    case "drink": {
      const sip = Math.max(0, Math.sin(lt * 1.15));
      armRx = base("armRx") - 0.3 - sip * 0.55;
      foreRx = -0.5 - sip * 1.15;
      headX += -sip * 0.14;
      break;
    }
    case "toast": {
      const raise = 0.75 + Math.sin(lt * 5.2) * 0.1;
      armRx = base("armRx") - raise;
      foreRx = -0.35;
      armRz = base("armRz") - 0.25;
      headY *= 0.4;
      headX += -0.05;
      bodyY += Math.abs(Math.sin(lt * 5.2)) * 0.012;
      break;
    }
    case "laugh":
      torsoX += -0.05 + Math.sin(lt * 6.5) * 0.035;
      headX += -0.12 + Math.sin(lt * 6.5) * 0.05;
      armLx = base("armLx") - 0.3; foreLx = -0.9;
      armRx = base("armRx") - 0.25 + gesture * 0.12; foreRx = -0.8;
      bodyY += Math.abs(Math.sin(lt * 6.5)) * 0.008;
      break;
    case "phone":
      armRx = base("armRx") - 0.42; foreRx = -1.05;
      armLx = base("armLx") - 0.38; foreLx = -1.0;
      headX += 0.34;
      torsoX += 0.06;
      foreRx += Math.sin(lt * 7) * 0.03; // lướt màn hình
      break;
    case "menu":
      armRx = base("armRx") - 0.5; foreRx = -0.85;
      armLx = base("armLx") - 0.5; foreLx = -0.85;
      headX += 0.22;
      headY = Math.sin(lt * 0.9) * 0.28; // đọc qua lại
      break;
    case "call":
      armRz = base("armRz") - 2.35 + Math.sin(lt * 6) * 0.3; // vẫy gọi phục vụ
      armRx = base("armRx") - 0.2;
      foreRx = -0.3 + Math.sin(lt * 6) * 0.25;
      headY = 0.35;
      torsoY += 0.15;
      break;
    case "wipe":
      armRx = base("armRx") - 0.55; foreRx = -1.85 + Math.sin(lt * 3.4) * 0.12;
      headX += 0.08;
      break;
    case "fan":
      armRx = base("armRx") - 0.55;
      foreRx = -1.15 + Math.sin(lt * 8.5) * 0.38; // quạt tay
      headX += -0.04;
      break;
    case "scratch":
      armRz = base("armRz") - 2.15;
      foreRx = -2.15 + Math.sin(lt * 9) * 0.16;
      headZ += 0.09;
      break;
    case "hair":
      armRz = base("armRz") - 2.3;
      foreRx = -1.9 + Math.sin(lt * 2.2) * 0.2;
      headZ += -0.06;
      break;
    case "hip":
      armLz = base("armLz") + 0.62; foreLx = -1.25; // chống hông
      bodyZ += 0.045;
      headY *= 0.6;
      break;
    case "look":
      headY = Math.sin(lt * 0.55) * 0.75;
      torsoY = Math.sin(lt * 0.55) * 0.18;
      break;
    case "grill": {
      // chú Ba: tay phải đảo/lật đồ nướng, tay trái quạt than, cúi ngửi nếm
      armRx = base("armRx") - 0.62 + Math.sin(lt * 2.1) * 0.14;
      foreRx = -0.5 + Math.cos(lt * 2.1) * 0.22;
      armLx = base("armLx") - 0.5;
      foreLx = -0.9 + Math.sin(lt * 7.5) * 0.35;
      torsoX += 0.13;
      headX += 0.16 + Math.max(0, Math.sin(lt * 0.7)) * 0.1;
      break;
    }
    case "rao": {
      // cô Tư: tay quạt xấp vé chào khách, gật đầu rao
      armRx = base("armRx") - 0.7 + Math.sin(lt * 3.1) * 0.18;
      foreRx = -0.65 + Math.sin(lt * 6.2) * 0.3;
      armLx = base("armLx") - 0.35;
      foreLx = -0.8;
      headX += Math.abs(Math.sin(lt * 3.1)) * 0.06;
      torsoY += Math.sin(lt * 1.05) * 0.14;
      break;
    }
    case "shop":
      armRx = base("armRx") - 0.4 + gesture * 0.12;
      foreRx = -0.7 + gesture2 * 0.2;
      headY = Math.sin(lt * 0.7) * 0.4;
      break;
  }

  if (opts.sway) {
    // karaoke: đung đưa theo nhịp, tay phải cầm mic gần miệng
    bodyZ += Math.sin(lt * 2.4) * 0.055;
    torsoY += Math.sin(lt * 2.4) * 0.1;
    headZ += Math.sin(lt * 2.4 + 0.5) * 0.05;
    armLx = base("armLx") + Math.sin(lt * 2.4) * 0.24;
    armRx = base("armRx") - 0.85;
    foreRx = -1.2;
    bodyY += Math.abs(Math.sin(lt * 2.4)) * 0.018;
  }

  rig.propPhone.visible = behavior === "phone";
  rig.propGlass.visible = behavior === "drink" || behavior === "toast";
  rig.propChopsticks.visible = behavior === "eat";

  lerp(rig.torso, "x", torsoX);
  lerp(rig.torso, "y", torsoY);
  lerp(rig.head, "x", headX);
  lerp(rig.head, "y", headY);
  lerp(rig.head, "z", headZ);
  lerp(rig.armL, "x", armLx); lerp(rig.armR, "x", armRx);
  lerp(rig.armL, "z", armLz); lerp(rig.armR, "z", armRz);
  lerp(rig.foreL, "x", foreLx); lerp(rig.foreR, "x", foreRx);
  rig.body.rotation.z += (bodyZ - rig.body.rotation.z) * k;
  rig.body.position.y += (bodyY - rig.body.position.y) * k;
}

function buildStool(color: string): THREE.Group {
  const g = new THREE.Group();
  const m = mat(color, 0.38);
  g.add(box(0.36, 0.045, 0.36, m, 0, 0.3, 0, 0.02));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = box(0.05, 0.3, 0.05, m, sx * 0.14, 0.15, sz * 0.14);
    leg.rotation.z = sx * 0.1;
    leg.rotation.x = -sz * 0.1;
    g.add(leg);
  }
  return g;
}

function buildTable(occupied: boolean, tableColor = "#2456c8", chairColor = "#c23a30"): THREE.Group {
  const g = new THREE.Group();
  const blue = mat(tableColor, 0.34);
  g.add(box(0.98, 0.055, 0.98, blue, 0, 0.47, 0, 0.02));
  g.add(box(0.86, 0.04, 0.86, mat("#1c439e", 0.4), 0, 0.425, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = box(0.065, 0.46, 0.065, blue, sx * 0.4, 0.225, sz * 0.4);
    leg.rotation.z = sx * 0.07;
    leg.rotation.x = -sz * 0.07;
    g.add(leg);
  }
  // ghế nhựa đỏ quanh bàn
  const stoolAt = (x: number, z: number, ry: number) => {
    const s = buildStool(chairColor);
    s.position.set(x, 0, z);
    s.rotation.y = ry;
    g.add(s);
  };
  stoolAt(0, -0.82, 0.08);
  stoolAt(-0.82, 0.1, Math.PI / 2);
  stoolAt(0.82, -0.05, -Math.PI / 2);
  stoolAt(0.25, 0.85, Math.PI + 0.15);
  if (occupied) {
    // đĩa, ly bia, chai, chén chấm trên mặt bàn
    const plate = cyl(0.14, 0.1, 0.025, mat("#e9e2d2", 0.35), -0.12, 0.515, 0.05, 20);
    g.add(plate);
    g.add(ball(0.1, mat("#a86a35", 0.7), -0.12, 0.53, 0.05, 0.35));
    g.add(cyl(0.045, 0.038, 0.13, mat("#d99a2b", 0.2), 0.28, 0.565, -0.18, 14));
    g.add(cyl(0.045, 0.038, 0.13, mat("#d99a2b", 0.2), 0.3, 0.565, 0.22, 14));
    const bottle = cyl(0.04, 0.04, 0.24, mat("#5a3d1e", 0.25), -0.34, 0.62, -0.28, 12);
    g.add(bottle);
    g.add(cyl(0.016, 0.03, 0.09, mat("#5a3d1e", 0.25), -0.34, 0.78, -0.28, 10));
    g.add(cyl(0.055, 0.04, 0.035, mat("#e9e2d2", 0.35), 0.12, 0.52, 0.3, 14));
  }
  return g;
}

/** Đạo cụ nâng cấp/vật liệu + vạch ranh giới vỉa hè hiện thật trong cảnh 3D. */
function addOwnerOpsProps(scene: THREE.Scene, visual?: SceneVisual) {
  if (!visual) return;
  const lv = (id: string) => visual.upgradeLevels?.[id] ?? 0;
  const side = visual.kitchenSide ?? 1;
  if (visual.boundaryOn) {
    const tape = new THREE.Mesh(
      new THREE.BoxGeometry(15.5, 0.025, 0.16),
      new THREE.MeshStandardMaterial({ color: "#d8b84a", emissive: "#8a6a10", emissiveIntensity: 0.55, roughness: 0.6 }),
    );
    tape.position.set(0, 0.03, visual.layoutMode === "inside" ? 3.55 : 4.65);
    scene.add(tape);
    for (const x of [-7.6, -3.8, 0, 3.8, 7.6]) {
      scene.add(cyl(0.035, 0.05, 0.55, mat("#c9a83c", 0.6), x, 0.27, tape.position.z, 8));
    }
  }
  if (lv("facade") >= 1) {
    for (const x of [-6.9, 6.9]) {
      scene.add(cyl(0.26, 0.2, 0.42, mat("#8a5a44", 0.9), x, 0.21, -3.7, 12));
      scene.add(ball(0.34, mat("#4a6b3a", 0.95), x, 0.62, -3.7, 0.9));
    }
  }
  if (lv("kitchen") >= 2) {
    const hood = box(1.7, 0.5, 0.9, mat("#7a828c", 0.4, 0.7), side * 5.7, 2.05, 0.9, 0.03);
    scene.add(hood);
    scene.add(cyl(0.14, 0.14, 1.5, mat("#6b7280", 0.45, 0.7), side * 5.7, 2.95, 0.9, 12));
  }
  if (lv("cold") >= 1) {
    const fridge = box(0.95, 1.85, 0.8, mat("#b9c2c9", 0.35, 0.55), -side * 6.55, 0.93, -3.55, 0.03);
    scene.add(fridge);
    scene.add(box(0.78, 0.7, 0.05, mat("#5d7a8a", 0.25, 0.3), -side * 6.55, 1.35, -3.13));
    if (lv("cold") >= 3) scene.add(box(1.25, 0.85, 0.75, mat("#aeb8c0", 0.4, 0.5), -side * 5.15, 0.43, -3.6, 0.03));
  }
  if (lv("hygiene") >= 1) {
    scene.add(box(1.15, 0.85, 0.55, mat("#9aa2ac", 0.35, 0.7), -side * 6.4, 0.43, -1.9, 0.02));
    const trashColors = ["#3d7a4a", "#c9a83c", "#4a6b8a"];
    trashColors.forEach((c, i) => {
      scene.add(cyl(0.2, 0.16, 0.55, mat(c, 0.7), -side * (5.6 - i * 0.48), 0.28, -1.55, 12));
    });
  }
  if (lv("safety") >= 1) {
    for (const x of [-6.8, 6.8]) {
      scene.add(cyl(0.09, 0.09, 0.42, mat("#b03a30", 0.5), x, 0.21, -4.25, 12));
      scene.add(cyl(0.025, 0.025, 0.14, mat("#2c2f35", 0.5), x, 0.48, -4.25, 8));
    }
    const exit = box(0.85, 0.3, 0.08, new THREE.MeshStandardMaterial({
      color: "#14532d", emissive: "#22c55e", emissiveIntensity: 0.9, roughness: 0.5,
    }), 1.7, 3.55, -4.78);
    scene.add(exit);
  }
  if (lv("sound") >= 1) {
    for (const x of [-6.7, 6.7]) {
      scene.add(box(0.42, 0.72, 0.42, mat("#23262e", 0.6), x, 1.65, -3.4, 0.03));
      scene.add(cyl(0.13, 0.13, 0.05, mat("#4a4f57", 0.5), x, 1.55, -3.17, 16));
    }
  }
  if (lv("space") >= 1) {
    const backdrop = box(3.4, 2.1, 0.1, mat(visual.accent, 0.85), -side * 5.9, 1.25, 2.9, 0.02);
    backdrop.rotation.y = side * 0.5;
    scene.add(backdrop);
  }
  if (lv("tables") >= 3) {
    for (const [x, z] of tablePosFor(visual).slice(0, 4)) {
      const umbrella = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 0.3, 12, 1, true),
        new THREE.MeshStandardMaterial({ color: visual.awning, roughness: 0.85, side: THREE.DoubleSide }),
      );
      umbrella.position.set(x, 2.05, z);
      umbrella.castShadow = true;
      scene.add(umbrella);
      scene.add(cyl(0.025, 0.025, 1.6, mat("#5d4630", 0.8), x, 1.25, z, 8));
    }
  }
  // Cảnh đặc trưng: lan can rooftop / dù biển / đèn lồng phố cổ / cây sân vườn
  if (visual.styleId === "rooftop") {
    for (let x = -7.5; x <= 7.5; x += 1.25) scene.add(box(0.06, 0.95, 0.06, mat("#8a9099", 0.4, 0.7), x, 0.48, 4.35));
    scene.add(box(15.4, 0.07, 0.07, mat("#a8b0b8", 0.35, 0.8), 0, 0.97, 4.35));
    scene.add(box(15.4, 0.5, 0.04, new THREE.MeshStandardMaterial({ color: "#7a9aa8", transparent: true, opacity: 0.28, roughness: 0.15 }), 0, 0.62, 4.35));
  }
  if (visual.styleId === "oc-ven-bien" || visual.styleId === "san-vuon" || visual.styleId === "ven-song") {
    for (const x of [-7.2, 7.2]) {
      scene.add(cyl(0.09, 0.13, 2.6, mat("#6e5136", 0.95), x, 1.3, 3.4, 10));
      scene.add(ball(0.85, mat("#4a6b3a", 0.95), x, 2.95, 3.4, 0.75));
    }
  }
  if (visual.styleId === "pho-co-hoi-an") {
    const lanternColors = ["#b45a3a", "#c9a44e", "#7d9484", "#a85a6e"];
    for (let i = 0; i < 8; i++) {
      const x = -6.3 + i * 1.8;
      const lantern = ball(0.17, new THREE.MeshStandardMaterial({
        color: lanternColors[i % 4], emissive: lanternColors[i % 4], emissiveIntensity: 0.55, roughness: 0.7,
      }), x, 2.75 - (i % 2) * 0.22, 2.6, 1.25);
      scene.add(lantern);
    }
  }
}

export interface ServedDish { id: string; eaten: boolean; }

/** Hình 3D riêng cho từng món/đồ uống gọi được: ly, đĩa, nồi lẩu hoặc tô. */
const DISH_3D: Record<string, { kind: "glass" | "plate" | "pot" | "bowl"; color: string; garnish?: string; foam?: boolean; straw?: boolean; hot?: boolean }> = {
  peanut: { kind: "plate", color: "#c98d4b" },
  tea: { kind: "glass", color: "#b7c95e", straw: true },
  beer: { kind: "glass", color: "#e8a41c", foam: true },
  water: { kind: "glass", color: "#bfe3f2" },
  soda: { kind: "glass", color: "#7a2d1d", straw: true },
  squid: { kind: "plate", color: "#d9b380", garnish: "#c23a30", hot: true },
  tofu: { kind: "plate", color: "#e8c96a", garnish: "#3a7040", hot: true },
  snail: { kind: "bowl", color: "#8a5a33", garnish: "#3a7040", hot: true },
  chicken: { kind: "plate", color: "#b45a28", garnish: "#e8c96a", hot: true },
  hotpot: { kind: "pot", color: "#c93a22", garnish: "#3a7040", hot: true },
  beef: { kind: "plate", color: "#7a3b22", garnish: "#2e5d33", hot: true },
  "lau-mam": { kind: "pot", color: "#8a6a3a", garnish: "#7a4a8a", hot: true },
  "ga-dalat": { kind: "plate", color: "#c47a30", garnish: "#3a7040", hot: true },
  "hai-san": { kind: "plate", color: "#e07a4a", garnish: "#c23a30", hot: true },
  "bun-bo": { kind: "bowl", color: "#a83a26", garnish: "#3a7040", hot: true },
  "bia-hoi-hn": { kind: "glass", color: "#f0b93c", foam: true },
  "nem-chua": { kind: "plate", color: "#d98a4a", garnish: "#3a7040", hot: true },
  "lau-phu-quoc": { kind: "pot", color: "#d96a2a", garnish: "#e07a4a", hot: true },
  "muc-mot-nang": { kind: "plate", color: "#e0c090", garnish: "#c23a30", hot: true },
  "oc-huong": { kind: "bowl", color: "#a86a35", garnish: "#e8e2d2", hot: true },
  signature: { kind: "plate", color: "#f0a63c", garnish: "#c23a30", hot: true },
};

function buildDishModel(dishId: string, eaten = false): THREE.Group {
  const spec = DISH_3D[dishId] ?? { kind: "plate" as const, color: "#a86a35", hot: true };
  const g = new THREE.Group();
  const ceramic = mat("#f2ead8", 0.3);
  const foodScale = eaten ? 0.35 : 1;
  if (spec.kind === "glass") {
    const glass = cyl(0.052, 0.043, 0.16, mat(spec.color, 0.15), 0, 0.08, 0, 16);
    glass.scale.y = eaten ? 0.45 : 1;
    glass.position.y = eaten ? 0.036 : 0.08;
    g.add(glass);
    g.add(cyl(0.056, 0.05, 0.02, mat("#e9e2d2", 0.2), 0, 0.01, 0, 16));
    if (spec.foam && !eaten) g.add(ball(0.05, mat("#fdf6e3", 0.55), 0, 0.165, 0, 0.45));
    if (spec.straw && !eaten) {
      const straw = cyl(0.008, 0.008, 0.2, mat("#c23a30", 0.5), 0.03, 0.17, 0, 8);
      straw.rotation.z = -0.28;
      g.add(straw);
    }
  } else if (spec.kind === "pot") {
    g.add(cyl(0.175, 0.15, 0.11, mat("#8a9099", 0.32, 0.85), 0, 0.055, 0, 22));
    const broth = cyl(0.16, 0.16, 0.02, mat(spec.color, 0.25), 0, 0.105, 0, 22);
    broth.scale.y = foodScale;
    g.add(broth);
    if (!eaten) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.add(ball(0.032, mat(i % 2 ? (spec.garnish ?? "#3a7040") : "#e8c96a", 0.6),
          Math.cos(a) * 0.09, 0.12, Math.sin(a) * 0.09, 0.55));
      }
    }
    g.add(cyl(0.09, 0.11, 0.05, mat("#3d434d", 0.5, 0.6), 0, 0.012, 0, 16)); // bếp mini
  } else if (spec.kind === "bowl") {
    g.add(cyl(0.135, 0.08, 0.095, ceramic, 0, 0.048, 0, 20));
    g.add(cyl(0.138, 0.135, 0.018, mat("#2456c8", 0.35), 0, 0.092, 0, 20));
    const top = cyl(0.12, 0.12, 0.018, mat(spec.color, 0.35), 0, 0.095, 0, 20);
    top.scale.y = foodScale;
    g.add(top);
    if (!eaten) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.5;
        g.add(ball(0.03, mat(i % 2 ? (spec.garnish ?? "#3a7040") : "#e8c96a", 0.6),
          Math.cos(a) * 0.065, 0.11, Math.sin(a) * 0.065, 0.6));
      }
    }
  } else {
    g.add(cyl(0.155, 0.11, 0.028, ceramic, 0, 0.014, 0, 22));
    const mound = ball(0.115, mat(spec.color, 0.65), 0, 0.045, 0, 0.42 * foodScale);
    g.add(mound);
    if (!eaten) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        g.add(ball(0.03, mat(i % 2 ? (spec.garnish ?? "#3a7040") : "#f2ead8", 0.6),
          Math.cos(a) * 0.075, 0.075, Math.sin(a) * 0.075, 0.6));
      }
    }
  }
  g.userData.hot = !!spec.hot && !eaten;
  return g;
}

let steamTexture: THREE.CanvasTexture | null = null;
function getSteamTexture(): THREE.CanvasTexture {
  if (!steamTexture) {
    steamTexture = canvasTexture(128, 128, (g) => {
      const grad = g.createRadialGradient(64, 64, 4, 64, 64, 58);
      grad.addColorStop(0, "rgba(255,250,240,0.85)");
      grad.addColorStop(0.55, "rgba(255,244,220,0.32)");
      grad.addColorStop(1, "rgba(255,244,220,0)");
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    });
  }
  return steamTexture;
}

function buildMotorbike(): THREE.Group {
  const g = new THREE.Group();
  const body = mat("#3a3f47", 0.35, 0.35);
  const dark = mat("#1d1f24", 0.6);
  const chrome = mat("#b9bec7", 0.25, 0.9);
  for (const x of [-0.62, 0.62]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.055, 10, 26), dark);
    wheel.position.set(x, 0.31, 0);
    wheel.castShadow = true;
    g.add(wheel);
    const hub = cyl(0.05, 0.05, 0.07, chrome, x, 0.31, 0, 12);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    for (let i = 0; i < 5; i++) {
      const spoke = box(0.02, 0.56, 0.02, chrome, x, 0.31, 0);
      spoke.rotation.z = (i / 5) * Math.PI;
      g.add(spoke);
    }
  }
  const frame = box(1.05, 0.16, 0.2, body, -0.05, 0.52, 0, 0.05);
  frame.rotation.z = 0.08;
  g.add(frame);
  g.add(box(0.62, 0.11, 0.26, dark, -0.32, 0.78, 0, 0.04)); // yên
  const shield = box(0.1, 0.62, 0.34, body, 0.52, 0.72, 0, 0.04); // yếm trước
  shield.rotation.z = -0.28;
  g.add(shield);
  g.add(box(0.34, 0.3, 0.36, dark, -0.78, 0.82, 0, 0.03)); // thùng sau
  const bar = cyl(0.02, 0.02, 0.56, chrome, 0.62, 1.06, 0, 8);
  bar.rotation.x = Math.PI / 2;
  g.add(bar);
  g.add(limb(new THREE.Vector3(0.58, 0.95, 0), new THREE.Vector3(0.62, 1.06, 0), 0.025, chrome));
  for (const s of [-1, 1]) {
    g.add(limb(new THREE.Vector3(0.62, 1.06, s * 0.2), new THREE.Vector3(0.58, 1.22, s * 0.3), 0.012, chrome));
    const mirror = ball(0.055, chrome, 0.58, 1.24, s * 0.31, 0.8);
    mirror.scale.z = 1.3;
    g.add(mirror);
  }
  const helmet = ball(0.14, mat("#22252b", 0.3), -0.25, 0.92, 0, 0.82);
  g.add(helmet);
  const exhaust = cyl(0.045, 0.05, 0.62, chrome, -0.45, 0.3, 0.14, 12);
  exhaust.rotation.z = Math.PI / 2 - 0.12;
  g.add(exhaust);
  const stand = limb(new THREE.Vector3(-0.1, 0.35, 0.05), new THREE.Vector3(-0.22, 0.02, 0.3), 0.02, dark);
  g.add(stand);
  g.rotation.z = 0.045;
  return g;
}

function buildCar(color: string): THREE.Group {
  const g = new THREE.Group();
  const body = mat(color, 0.28, 0.55);
  g.add(box(2.5, 0.52, 1.14, body, 0, 0.52, 0, 0.09));
  g.add(box(1.35, 0.46, 1.04, mat("#1c2733", 0.16, 0.4), -0.12, 0.98, 0, 0.08));
  g.add(box(1.42, 0.07, 1.08, body, -0.12, 1.24, 0, 0.03));
  for (const x of [-0.82, 0.82]) for (const z of [-0.56, 0.56]) {
    const wheel = cyl(0.27, 0.27, 0.14, mat("#14161a", 0.7), x, 0.27, z, 18);
    wheel.rotation.x = Math.PI / 2;
    g.add(wheel);
    const hub = cyl(0.12, 0.12, 0.15, mat("#b9bec7", 0.3, 0.85), x, 0.27, z, 12);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
  }
  return g;
}

function buildBicycle(color: string): THREE.Group {
  const g = new THREE.Group();
  const frame = mat(color, 0.4, 0.5);
  for (const x of [-0.42, 0.42]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 8, 24), mat("#1d1f24", 0.6));
    wheel.position.set(x, 0.3, 0);
    wheel.castShadow = true;
    g.add(wheel);
  }
  g.add(limb(new THREE.Vector3(-0.42, 0.3, 0), new THREE.Vector3(-0.05, 0.72, 0), 0.02, frame));
  g.add(limb(new THREE.Vector3(-0.05, 0.72, 0), new THREE.Vector3(0.34, 0.78, 0), 0.02, frame));
  g.add(limb(new THREE.Vector3(0.34, 0.78, 0), new THREE.Vector3(0.42, 0.3, 0), 0.02, frame));
  g.add(limb(new THREE.Vector3(-0.42, 0.3, 0), new THREE.Vector3(0.05, 0.34, 0), 0.02, frame));
  g.add(box(0.24, 0.05, 0.16, mat("#3c3830", 0.8), -0.08, 0.76, 0, 0.02));
  const bar = cyl(0.015, 0.015, 0.42, mat("#b9bec7", 0.3, 0.85), 0.36, 0.86, 0, 8);
  bar.rotation.x = Math.PI / 2;
  g.add(bar);
  return g;
}

/** Đèn xe: pha + quầng + vệt sáng mặt đường, đèn hậu/ phanh, xi-nhan. */
function addVehicleLights(g: THREE.Group, frontX: number, y: number, spread: number, night = true) {
  const glow = getSteamTexture();
  const brakeMats: THREE.MeshStandardMaterial[] = [];
  const indicatorMats: THREE.MeshStandardMaterial[] = [];
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 10),
      new THREE.MeshStandardMaterial({ color: "#fff3cf", emissive: "#ffd98a", emissiveIntensity: night ? 2.2 : 0.6 }),
    );
    lamp.position.set(frontX, y, side * spread);
    g.add(lamp);
    if (night) {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glow, transparent: true, depthWrite: false, opacity: 0.5, color: "#ffdf9e",
      }));
      halo.position.set(frontX + 0.12, y, side * spread);
      halo.scale.set(0.85, 0.55, 1);
      g.add(halo);
      // vệt đèn pha quét mặt đường phía trước
      const beam = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 0.85),
        new THREE.MeshBasicMaterial({
          map: glow, transparent: true, depthWrite: false, opacity: 0.34,
          color: "#ffe2a8", blending: THREE.AdditiveBlending,
        }),
      );
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(frontX + 1.35, -y + 0.06, side * spread * 0.8);
      beam.renderOrder = 2;
      g.add(beam);
    }
    const tailMat = new THREE.MeshStandardMaterial({
      color: "#5a0f0f", emissive: "#e5484d", emissiveIntensity: night ? 1.6 : 0.5,
    });
    brakeMats.push(tailMat);
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), tailMat);
    tail.position.set(-frontX, y, side * spread);
    g.add(tail);
    const indMat = new THREE.MeshStandardMaterial({
      color: "#6b4a10", emissive: "#ffb340", emissiveIntensity: 0.15,
    });
    indicatorMats.push(indMat);
    const ind = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), indMat);
    ind.position.set(frontX * 0.92, y + 0.02, side * (spread + 0.09));
    g.add(ind);
  }
  return { brakeMats, indicatorMats };
}

function buildBus(color: string): THREE.Group {
  const g = new THREE.Group();
  const body = mat(color, 0.4, 0.3);
  g.add(box(4.6, 1.5, 1.5, body, 0, 1.05, 0, 0.08));
  g.add(box(4.62, 0.5, 1.52, mat("#22303e", 0.2, 0.3), 0, 1.42, 0, 0.05));
  g.add(box(4.62, 0.16, 1.52, mat("#f2ead8", 0.6), 0, 0.62, 0));
  for (const x of [-1.55, 1.55]) for (const z of [-0.72, 0.72]) {
    const wheel = cyl(0.34, 0.34, 0.16, mat("#14161a", 0.7), x, 0.34, z, 18);
    wheel.rotation.x = Math.PI / 2;
    g.add(wheel);
  }
  return g;
}

function buildTruck(color: string): THREE.Group {
  const g = new THREE.Group();
  g.add(box(1.15, 1.05, 1.35, mat(color, 0.4, 0.3), 1.55, 0.85, 0, 0.06));
  g.add(box(0.7, 0.5, 1.2, mat("#22303e", 0.2, 0.3), 1.75, 1.18, 0, 0.04));
  g.add(box(2.9, 1.55, 1.45, mat("#d8d3c8", 0.7), -0.75, 1.12, 0, 0.03));
  for (const x of [-1.7, 1.45]) for (const z of [-0.68, 0.68]) {
    const wheel = cyl(0.33, 0.33, 0.15, mat("#14161a", 0.7), x, 0.33, z, 18);
    wheel.rotation.x = Math.PI / 2;
    g.add(wheel);
  }
  return g;
}

function buildPlant(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.2, 0.15, 0.34, mat("#9a5b3c", 0.85), 0, 0.17, 0, 14));
  g.add(cyl(0.03, 0.04, 0.4, mat("#4a3a28", 0.9), 0, 0.5, 0, 8));
  const greens = ["#2e5d33", "#3a7040", "#274e2c", "#47854a"];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const leaf = ball(0.21 + (i % 3) * 0.05, mat(greens[i % greens.length] ?? "#2e5d33", 0.9),
      Math.cos(a) * 0.16, 0.82 + (i % 3) * 0.13, Math.sin(a) * 0.16, 0.78);
    g.add(leaf);
  }
  g.scale.setScalar(scale);
  return g;
}

interface SceneRefs {
  customerGroups: Map<number, THREE.Group>;
  tableGroups: Map<number, THREE.Group>;
  smoke: THREE.Sprite[];
  ember: THREE.MeshStandardMaterial;
  fan: THREE.Group | null;
  hero: THREE.Group | null;
  bulbs: THREE.MeshStandardMaterial[];
  server: THREE.Group | null;
  serverTray: THREE.Group | null;
  servedGroup: THREE.Group | null;
  servedKey: string;
  steam: Array<{ sprite: THREE.Sprite; base: THREE.Vector3; phase: number }>;
  npcs: Map<string, THREE.Group>;
  staffExtras: Array<{ group: THREE.Group; spots: Array<[number, number]>; idx: number; pauseUntil: number }>;
  traffic: TrafficVehicle[];
  pedestrians: Pedestrian[];
  lightLamps: Array<{ axis: "EW" | "NS"; color: "red" | "yellow" | "green"; mat: THREE.MeshStandardMaterial }>;
  pedLamps: Array<{ axis: "EW" | "NS"; walk: THREE.MeshStandardMaterial; stop: THREE.MeshStandardMaterial }>;
  countdown: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; last: number } | null;
  cityGroup: THREE.Group | null;
  cityChunks: Map<string, THREE.Group>;
  cityFocusKey: string;
  signMats: THREE.MeshStandardMaterial[];
  treeTops: THREE.Group[];
  updateCityChunks: ((x: number, z: number) => void) | null;
  respawnVehicle: ((v: TrafficVehicle) => void) | null;
  parkedBike: THREE.Group | null;
  bikeRider: THREE.Group | null;
  objectiveMarker: THREE.Group | null;
  /** Loa kẹo kéo karaoke + LED + sóng âm + nốt nhạc + mic người hát. */
  vipDoor: THREE.Group | null;
  karaokeSpeaker: THREE.Group | null;
  karaokeLedMats: THREE.MeshStandardMaterial[];
  karaokeWaves: THREE.Mesh[];
  karaokeNotes: THREE.Sprite[];
  karaokeMic: THREE.Group | null;
  /** Nhiều bạn nhậu: mỗi người một cặp bản đi bộ + bản ngồi đúng ghế của mình. */
  buddyPool: Array<{
    walk: THREE.Group; seat: THREE.Group;
    shirtMats: THREE.MeshStandardMaterial[];
  }>;
}
export interface BuddyVisual {
  key: string;
  color: string;
  gender: "nam" | "nu";
  phase: "coming" | "seated";
  /** Ghế riêng đã giữ cho người này (0 = ghế người chơi, 1.. = ghế bạn nhậu). */
  seatIndex: number;
  name?: string;
}
/** Tọa độ ghế quanh bàn khách (8 ghế) / sofa VIP (tối đa 10 chỗ). */
export function guestSeatPose(seatIndex: number, vip: boolean): { x: number; y: number; z: number; rot: number } {
  if (vip) {
    const spots: Array<[number, number, number]> = [
      [-0.6, 0.3, -1.5], [0.55, 0.28, -1.45], [-2.2, 0.28, -1.45], [1.55, 0.28, -1.45],
      [-3.35, 0.28, -0.1], [-1.6, 0.02, 0.8], [0.4, 0.02, 0.9], [1.9, 0.02, 0.65],
      [-3.35, 0.28, 0.95], [2.95, 0.02, -0.25],
    ];
    const [x, y, z] = spots[Math.min(seatIndex, spots.length - 1)] ?? spots[1]!;
    return { x: VIP_ROOM_POS[0] + x, y, z, rot: Math.atan2(-0.6 - x, -0.15 - z) };
  }
  const cx = 0; const cz = -1.3; const r = 0.98;
  const angle = -Math.PI / 2 + seatIndex * (Math.PI / 4);
  const x = cx + Math.cos(angle) * r;
  const z = cz + Math.sin(angle) * r;
  return { x, y: 0.02, z, rot: Math.atan2(cx - x, cz - z) };
}

export interface SpeechBubble {
  npcId: string;
  speaker: "npc" | "player";
  name: string;
  text: string;
}
export type ServerAt = "home" | "player" | "kitchen" | "serving";
export type CameraPreset = "free" | "pov" | "owner" | "neighbor" | "character" | "top" | "street" | "viptable" | "karaoke";

/** Tình huống bất ngờ đang diễn ra quanh quán (1.000 tình huống, xem surpriseEvents.ts). */
export interface StreetEventVisual {
  /** Khóa duy nhất của lần xuất hiện (đổi = dựng lại nhóm diễn viên). */
  key: string;
  animation: "argue" | "traffic" | "crowd" | "help" | "celebrate" | "phone" | "search" | "weather";
  locationId: "table" | "sidewalk" | "intersection" | "grocery" | "vipdoor" | "market" | "street";
  icon: string;
  severity: number;
  tone: "positive" | "neutral" | "tense";
  speaker: string;
  dialogueText: string;
  /** Đang leo thang (chưa xử lý lâu) — cử chỉ mạnh hơn, vòng marker đỏ. */
  escalated?: boolean;
  /** Đã xử lý xong — diễn viên vỗ tay/bắt tay rồi tan dần. */
  resolved?: boolean;
}

export const STREET_EVENT_POS: Record<StreetEventVisual["locationId"], [number, number]> = {
  table: [2.4, 2.9],
  sidewalk: [-4.1, 5.1],
  intersection: [10.6, 6.9],
  grocery: [-2.6, 12.1],
  vipdoor: [6.9, 4.2],
  market: [-9.2, 5.6],
  street: [4.8, 7.4],
};

const EVENT_SHIRTS = ["#c94f42", "#3d8b5f", "#d9a03c", "#6d5bb0", "#2f6fb4", "#c9749b"];

/** Nhóm diễn viên tình huống: 2 nhân vật chính + đám đông + nhân viên/bảo vệ
 * khi mức độ cao + đạo cụ theo loại (xe máy đổ, thùng hàng, ô, điện thoại...).
 * Tối đa 7 người, tái dùng buildPerson, không dựng lại mỗi frame. */
function buildStreetEventGroup(visual: StreetEventVisual): THREE.Group {
  const group = new THREE.Group();
  const [ex, ez] = STREET_EVENT_POS[visual.locationId];
  group.position.set(ex, 0, ez);
  const seed = [...visual.key].reduce((a, c) => a + c.charCodeAt(0), 0);
  const actors: Array<{ group: THREE.Group; role: string; baseX: number; baseZ: number }> = [];
  const addPerson = (role: string, x: number, z: number, rotY: number, shirt: string, opts: Partial<PersonOpts> = {}) => {
    const person = buildPerson({
      skin: SKIN[(seed + actors.length) % SKIN.length]!,
      hair: HAIR[(seed + actors.length * 2) % HAIR.length]!,
      shirt, pants: "#333c4d", ...opts,
    });
    person.position.set(x, 0, z);
    person.rotation.y = rotY;
    group.add(person);
    actors.push({ group: person, role, baseX: x, baseZ: z });
    return person;
  };
  // hai nhân vật chính đối mặt nhau
  addPerson("mainA", -0.85, 0, Math.PI / 2, EVENT_SHIRTS[seed % EVENT_SHIRTS.length]!);
  addPerson("mainB", 0.85, 0.15, -Math.PI / 2, EVENT_SHIRTS[(seed + 3) % EVENT_SHIRTS.length]!,
    { longHair: seed % 2 === 0, female: seed % 2 === 0 });
  // đám đông tụ lại xem (2-4 người theo mức độ)
  const crowdCount = visual.tone === "positive" ? 4 : 2 + Math.min(2, visual.severity - 1);
  for (let i = 0; i < crowdCount; i++) {
    const ang = Math.PI * (0.15 + (i / Math.max(1, crowdCount - 1)) * 0.7);
    const r = 1.9 + (i % 2) * 0.35;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r * 0.8 + 0.4;
    addPerson("crowd", x, z, Math.atan2(-x, -z), EVENT_SHIRTS[(seed + i + 1) % EVENT_SHIRTS.length]!,
      { longHair: i % 2 === 1, female: i % 2 === 1 });
  }
  // nhân viên/bảo vệ tới hỗ trợ khi tình huống căng hoặc mức độ cao
  if (visual.severity >= 3 && visual.tone === "tense") {
    addPerson("staff", 0, -1.7, 0, "#1e4d8a", { apron: true });
  }
  // đạo cụ theo loại tình huống
  const props = new THREE.Group();
  if (visual.animation === "traffic") {
    // xe máy dừng/đổ nghiêng nhẹ + thùng hàng rơi + nón bảo hiểm dưới đất
    const scooter = new THREE.Group();
    scooter.add(box(0.34, 0.42, 1.15, mat("#c0392b", 0.45, 0.25), 0, 0.42, 0, 0.08));
    scooter.add(box(0.3, 0.16, 0.55, mat("#2a2420", 0.7), 0, 0.72, -0.18, 0.05));
    for (const dz of [-0.52, 0.52]) {
      const wheel = cyl(0.21, 0.21, 0.09, mat("#1d2026", 0.6), 0, 0.21, dz, 16);
      wheel.rotation.z = Math.PI / 2;
      scooter.add(wheel);
    }
    const bar = cyl(0.025, 0.025, 0.52, mat("#8a8f98", 0.35, 0.7), 0, 0.92, 0.48, 8);
    bar.rotation.z = Math.PI / 2;
    scooter.add(bar);
    const hazard = ball(0.045, new THREE.MeshStandardMaterial({
      color: "#ffb340", emissive: "#ff9500", emissiveIntensity: 2.4, roughness: 0.3,
    }), 0.2, 0.62, 0.55);
    hazard.name = "hazardLight";
    scooter.add(hazard);
    scooter.position.set(0.1, 0.02, 1.15);
    scooter.rotation.set(0, 0.7, 0.16);
    props.add(scooter);
    for (let i = 0; i < 3; i++) {
      const crate = box(0.42, 0.3, 0.42, mat(i % 2 ? "#b97a4e" : "#3d8b5f", 0.85),
        -0.7 + i * 0.55, 0.15, 1.7 + (i % 2) * 0.3, 0.02);
      crate.rotation.y = i * 0.5;
      crate.rotation.z = i === 1 ? 0.5 : 0.08;
      props.add(crate);
    }
    props.add(ball(0.16, mat("#2f6fb4", 0.4), -1.3, 0.1, 0.9, 0.75));
  } else if (visual.animation === "weather") {
    const umbrella = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 0.32, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: "#2f6fb4", roughness: 0.6, side: THREE.DoubleSide }),
    );
    umbrella.position.set(-0.85, 2.05, 0);
    umbrella.castShadow = true;
    props.add(umbrella);
    props.add(cyl(0.018, 0.018, 0.95, mat("#2a2420", 0.5), -0.85, 1.55, 0, 8));
  } else if (visual.animation === "celebrate") {
    for (let i = 0; i < 14; i++) {
      const confetti = box(0.07, 0.012, 0.045,
        mat(EVENT_SHIRTS[(seed + i) % EVENT_SHIRTS.length]!, 0.5),
        Math.sin(seed + i * 2.4) * 1.5, 1.6 + (i % 5) * 0.22, Math.cos(seed + i * 1.7) * 1.2);
      confetti.rotation.set(i, i * 1.3, i * 0.7);
      confetti.name = "confetti";
      props.add(confetti);
    }
  } else if (visual.animation === "search" || visual.animation === "help") {
    props.add(box(0.5, 0.34, 0.36, mat("#8a5a2b", 0.85), 0, 0.17, 0.75, 0.02));
    props.add(ball(0.13, mat("#f5ead6", 0.7), 0.45, 0.1, 0.55, 0.8));
  }
  group.add(props);
  // vòng marker dưới đất + biểu tượng nổi trên đầu
  const ringColor = visual.tone === "positive" ? "#3ecf6e" : visual.escalated ? "#e5484d" : "#ffb340";
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.55, 1.78, 40),
    new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.name = "eventRing";
  group.add(ring);
  const iconTex = canvasTexture(160, 160, (g) => {
    g.fillStyle = visual.tone === "positive" ? "rgba(22,101,52,0.92)" : "rgba(146,64,14,0.94)";
    g.beginPath(); g.arc(80, 80, 68, 0, Math.PI * 2); g.fill();
    g.lineWidth = 7; g.strokeStyle = "#f5ead6"; g.stroke();
    g.font = "76px 'Be Vietnam Pro', sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(visual.icon, 80, 86);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTex, transparent: true, depthTest: false }));
  sprite.scale.set(0.72, 0.72, 1);
  sprite.position.set(0, 2.65, 0);
  sprite.name = "eventIcon";
  sprite.renderOrder = 30;
  group.add(sprite);
  group.userData.actors = actors;
  group.userData.visualKey = visual.key;
  return group;
}

/** Diễn hoạt nhóm tình huống: chỉ tay cãi nhau, đám đông tụ/xem, vỗ tay khi
 * vui hoặc đã xử lý, cúi nhặt đồ, cầm điện thoại, che ô... */
function animateStreetEvent(group: THREE.Group, visual: StreetEventVisual, t: number, dt: number) {
  const actors = group.userData.actors as Array<{
    group: THREE.Group; role: string; baseX: number; baseZ: number;
  }> | undefined;
  if (!actors) return;
  const intensity = visual.resolved ? 0.4 : visual.escalated ? 1.5 : 1;
  actors.forEach((actor, i) => {
    const rig = actor.group.userData.rig as PersonRig | undefined;
    if (!rig) return;
    const lt = t * (1.6 + (i % 3) * 0.35) + i * 1.7;
    const gesture = Math.sin(lt * 2.8) * intensity;
    if (visual.resolved || visual.animation === "celebrate") {
      // vỗ tay / giơ tay chúc mừng
      rig.armL.rotation.z = 2.35 + Math.sin(lt * 5) * 0.3;
      rig.armR.rotation.z = -2.35 - Math.cos(lt * 5) * 0.3;
      rig.armL.rotation.x = -0.35; rig.armR.rotation.x = -0.35;
      rig.foreL.rotation.x = -0.5; rig.foreR.rotation.x = -0.5;
      actor.group.position.y = Math.abs(Math.sin(lt * 3.2)) * 0.06;
      rig.head.rotation.z = Math.sin(lt * 2) * 0.08;
    } else if (actor.role === "mainA" || actor.role === "mainB") {
      const dir = actor.role === "mainA" ? 1 : -1;
      if (visual.animation === "argue" || visual.animation === "traffic" || visual.animation === "crowd") {
        // chỉ tay về phía đối phương, thân nghiêng tới/lui theo lời nói
        rig.armR.rotation.x = -1.35 + gesture * 0.28;
        rig.armR.rotation.z = -0.15;
        rig.foreR.rotation.x = -0.12 + Math.abs(gesture) * 0.3;
        rig.armL.rotation.x = -0.45 + Math.cos(lt * 2.4) * 0.3 * intensity;
        rig.armL.rotation.z = 0.55;
        rig.foreL.rotation.x = -0.9;
        rig.torso.rotation.x = 0.1 + Math.sin(lt * 2.8) * 0.05 * intensity;
        rig.head.rotation.y = Math.sin(lt * 1.9) * 0.14;
        actor.group.position.x = actor.baseX + dir * Math.max(0, Math.sin(lt * 1.4)) * 0.14 * intensity;
        actor.group.position.y = Math.abs(Math.sin(lt * 4.2)) * 0.02;
      } else if (visual.animation === "phone") {
        rig.propPhone.visible = true;
        rig.armR.rotation.x = -0.85; rig.foreR.rotation.x = -1.15;
        rig.head.rotation.x = 0.32 + Math.sin(lt) * 0.05;
        rig.armL.rotation.x = -0.25 + gesture * 0.15;
        rig.foreL.rotation.x = -0.6;
        actor.group.position.y = 0;
      } else if (visual.animation === "search" || visual.animation === "help") {
        // cúi xuống nhặt/tìm đồ rồi đứng lên trao lại
        const bend = (Math.sin(lt * 1.15) + 1) / 2;
        rig.torso.rotation.x = bend * 0.72;
        rig.armR.rotation.x = -0.4 - bend * 0.75;
        rig.armL.rotation.x = -0.35 - bend * 0.6;
        rig.foreR.rotation.x = -0.25; rig.foreL.rotation.x = -0.25;
        rig.head.rotation.x = bend * 0.35;
        actor.group.position.y = -bend * 0.08;
      } else {
        animateIdle(actor.group, t + i, dt, { behavior: "talk" });
      }
    } else if (actor.role === "staff") {
      // nhân viên/bảo vệ giơ tay ra hiệu bình tĩnh, bước chậm vòng quanh
      rig.armR.rotation.x = -1.15 + Math.sin(lt * 2) * 0.18;
      rig.armL.rotation.x = -1.15 + Math.cos(lt * 2) * 0.18;
      rig.foreR.rotation.x = -0.2; rig.foreL.rotation.x = -0.2;
      actor.group.position.x = actor.baseX + Math.sin(t * 0.55) * 0.85;
      actor.group.rotation.y = Math.cos(t * 0.55) > 0 ? Math.PI / 2 : -Math.PI / 2;
      actor.group.position.y = Math.abs(Math.sin(t * 5.5)) * 0.025;
    } else {
      // đám đông: đứng xem, chỉ trỏ, xì xào, lùi lại khi căng thẳng
      const back = visual.escalated ? 0.3 : 0;
      actor.group.position.x = actor.baseX * (1 + back * 0.12);
      actor.group.position.z = actor.baseZ + back;
      if (i % 2 === 0) {
        rig.armR.rotation.x = -1.2 + gesture * 0.16;
        rig.foreR.rotation.x = -0.15;
        rig.head.rotation.y = Math.sin(lt * 1.6) * 0.2;
      } else {
        animateIdle(actor.group, t + i * 0.7, dt, { behavior: i % 3 === 0 ? "phone" : "talk" });
      }
      actor.group.position.y = Math.abs(Math.sin(lt * 2.6)) * 0.015;
    }
  });
  const ring = group.getObjectByName("eventRing") as THREE.Mesh | undefined;
  if (ring) {
    const pulse = 1 + Math.sin(t * (visual.escalated ? 6 : 3.2)) * 0.07;
    ring.scale.set(pulse, pulse, 1);
    (ring.material as THREE.MeshBasicMaterial).opacity = visual.resolved ? 0.35 : 0.6 + Math.sin(t * 3.2) * 0.2;
  }
  const icon = group.getObjectByName("eventIcon");
  if (icon) icon.position.y = 2.65 + Math.sin(t * 2.6) * 0.09;
  const hazard = group.getObjectByName("hazardLight") as THREE.Mesh | undefined;
  if (hazard) {
    const on = Math.sin(t * 7) > 0;
    (hazard.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 3.4 : 0.25;
    hazard.scale.setScalar(on ? 1.25 : 0.9);
  }
  group.traverse((obj) => {
    if (obj.name === "confetti") {
      obj.position.y -= dt * 0.35;
      obj.rotation.x += dt * 2.4;
      obj.rotation.z += dt * 1.8;
      if (obj.position.y < 0.25) obj.position.y = 2.4;
    }
  });
}


/** Xe chạy theo tuyến qua ngã tư, tuân thủ đèn + xếp hàng. */
interface TrafficVehicle {
  group: THREE.Group;
  route: TrafficRoute;
  dist: number;
  speed: number;
  cruise: number;
  length: number;
  brakeMats: THREE.MeshStandardMaterial[];
  indicatorMats: THREE.MeshStandardMaterial[];
  wait: number;
}
interface TrafficRoute {
  id: string;
  laneKey: string;
  axis: "EW" | "NS";
  points: THREE.Vector3[];
  cum: number[];
  total: number;
  stopDist: number;
  turnStart: number;
  turnEnd: number;
}
interface Pedestrian {
  group: THREE.Group;
  mode: "cross" | "sidewalk";
  axis: "EW" | "NS";
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  speed: number;
  state: "wait" | "walk";
  phase: number;
}

/** Trạng thái đi dạo thế giới mở quanh quán (chia sẻ giữa cảnh 3D và HUD). */
export interface RoamState {
  x: number; z: number; heading: number;
  moveX: number; moveZ: number; run: boolean;
  riding: boolean; targetId: string | null;
  camYaw: number; camPitch: number; camDist: number;
  bikeX: number; bikeZ: number; bikeHeading: number;
  waypoint: { x: number; z: number; label: string } | null;
  atBoundary: boolean;
  /** Vị trí cô Tư bán vé số (cập nhật mỗi frame) cho minimap/objective. */
  coTuX?: number; coTuZ?: number;
}
export function createRoamState(): RoamState {
  return {
    x: 0, z: 4.3, heading: Math.PI, moveX: 0, moveZ: 0, run: false,
    riding: false, targetId: null, camYaw: 0, camPitch: 0.42, camDist: 6.2,
    bikeX: -5.9, bikeZ: 3.1, bikeHeading: 0.5,
    waypoint: null, atBoundary: false,
  };
}

export type SkyMode = "night" | "dusk" | "day";

/** HUD đi dạo: joystick, minimap ngã tư, bản đồ thành phố 5 km, waypoint, ngày/hoàng hôn/đêm. */
export function RoamHud({ state, targetLabel, objectiveLabel, objectivePos, onAction, onExit, skyMode, onCycleSky, regionId, backdrop, exitLabel = "Về bàn" }: {
  state: RoamState;
  targetLabel: string | null;
  objectiveLabel: string;
  objectivePos: [number, number] | null;
  onAction: () => void;
  onExit: () => void;
  skyMode: SkyMode;
  onCycleSky: () => void;
  regionId?: string;
  backdrop?: string;
  exitLabel?: string;
}) {
  const [, setTick] = useState(0);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [mapOpen, setMapOpen] = useState(false);
  const [seedText, setSeedText] = useState("");
  const joyRef = useRef<HTMLDivElement>(null);
  const settings = getCitySettings();
  const region = settings.regionStyle === "auto" ? (regionId ?? "nam") : settings.regionStyle;
  const pois = cityPois(settings.seed, region, backdrop ?? "city");
  useEffect(() => {
    const iv = window.setInterval(() => setTick((t) => t + 1), 200);
    return () => window.clearInterval(iv);
  }, []);
  const joyMove = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let dx = (clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    let dy = (clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    setKnob({ x: dx * 30, y: dy * 30 });
    state.moveX = dx;
    state.moveZ = -dy;
  };
  const joyEnd = () => { setKnob({ x: 0, y: 0 }); state.moveX = 0; state.moveZ = 0; };
  // minimap quanh quán: thấy ngã tư, quán, người chơi, waypoint
  const mini = (x: number, z: number) => ({
    left: `${((x + 16) / 44) * 100}%`,
    top: `${((z + 12) / 36) * 100}%`,
  });
  const distHome = Math.hypot(state.x, state.z);
  const waypointDist = state.waypoint
    ? Math.hypot(state.waypoint.x - state.x, state.waypoint.z - state.z) : null;
  const compass = state.waypoint
    ? Math.atan2(state.waypoint.x - state.x, -(state.waypoint.z - state.z)) * 180 / Math.PI
    : null;
  const regenerate = (seed?: number) => {
    updateCitySettings({ seed: seed ?? Math.floor(Math.random() * 900000000) + 10000000 });
    setSeedText("");
  };
  const applySeed = () => {
    const n = Number(seedText.replace(/\D/g, ""));
    if (Number.isFinite(n) && n > 0) regenerate(n);
  };
  const goHome = () => {
    state.x = 0; state.z = 4.3; state.heading = Math.PI;
    state.bikeX = -5.9; state.bikeZ = 3.1; state.riding = false;
    state.waypoint = null;
    setMapOpen(false);
  };
  // bản đồ thế giới: tọa độ SVG, tâm quán, vòng 5 km
  const mapScale = 150 / CITY_RADIUS;
  const toMap = (x: number, z: number): [number, number] => [160 + x * mapScale, 160 + z * mapScale];
  const [playerMx, playerMy] = toMap(state.x, state.z);
  const gridLines: number[] = [];
  for (let k = -13; k <= 13; k++) gridLines.push(k);
  const skyLabel = skyMode === "night" ? "Đêm" : skyMode === "dusk" ? "Hoàng hôn" : "Ngày";
  return (
    <>
      <div className="absolute left-2 top-14 z-20 w-32 rounded-2xl border border-amber-100/30 bg-black/55 p-1.5 backdrop-blur-sm" aria-label="Bản đồ nhỏ quanh quán">
        <button type="button" onClick={() => setMapOpen(true)}
          aria-label="Mở bản đồ thành phố 5 km quanh quán" title="Bản đồ thành phố 5 km"
          className="relative block h-24 w-full overflow-hidden rounded-xl bg-[#24301f] text-left">
          <span className="absolute inset-x-0 top-[47%] h-[19%] bg-[#3a3f47]" aria-hidden="true" />
          <span className="absolute inset-y-0 left-[61%] w-[16%] bg-[#3a3f47]" aria-hidden="true" />
          <span className="absolute inset-x-0 top-[56%] border-t border-dashed border-amber-200/60" aria-hidden="true" />
          <span className="absolute inset-y-0 left-[69%] border-l border-dashed border-amber-200/60" aria-hidden="true" />
          <span className="absolute left-[30%] top-[24%] rounded bg-amber-500 px-1 text-[8px] font-black text-[#2a1a05]">QUÁN</span>
          <span className="absolute left-[27%] top-[74%] rounded bg-red-600 px-1 text-[8px] font-black text-white" title="Tạp hoá Cô Sáu đối diện quán">TẠP HOÁ</span>
          <span className="absolute left-[35%] top-[47%] h-[19%] w-[5%] opacity-70" aria-hidden="true"
            style={{ background: "repeating-linear-gradient(180deg,#f2f0e8 0 3px,transparent 3px 7px)" }} />
          <span className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 ring-2 ring-black/40" style={mini(5.55, -0.15)} title="Chú Ba" />
          <span className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-400 ring-2 ring-black/40" style={mini(state.bikeX, state.bikeZ)} title="Xe máy" />
          {state.waypoint && (
            <span className="anim-floaty absolute grid h-4 w-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-yellow-300 text-[9px] ring-2 ring-yellow-600"
              style={mini(state.waypoint.x, state.waypoint.z)} title={state.waypoint.label}>★</span>
          )}
          {objectivePos && !state.waypoint && (
            <span className="anim-floaty absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-yellow-300 ring-2 ring-yellow-600" style={mini(objectivePos[0], objectivePos[1])} title="Mục tiêu" />
          )}
          {typeof state.coTuX === "number" && typeof state.coTuZ === "number" && (
            <span className="anim-floaty absolute -translate-x-1/2 -translate-y-1/2 rounded bg-pink-600 px-1 text-[8px] font-black text-white ring-1 ring-pink-200"
              style={mini(state.coTuX, state.coTuZ)} title="Cô Tư · Bán vé số">CÔ TƯ 🎟️</span>
          )}
          <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-[3px] ring-emerald-500" style={mini(state.x, state.z)} title="Bạn" />
          <span className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded bg-black/65 px-1 py-0.5 text-[8px] font-extrabold text-amber-100">
            <MapIcon size={9} /> 5 km
          </span>
        </button>
        <p className="mt-1 px-0.5 text-[10px] font-bold leading-tight text-amber-100">
          {state.waypoint
            ? <>★ {state.waypoint.label} · {waypointDist !== null ? formatDistance(waypointDist) : ""}</>
            : <>🎯 {objectiveLabel}</>}
        </p>
        <p className="px-0.5 text-[10px] font-semibold text-amber-100/75">
          Cách quán {formatDistance(distHome)} · {districtName(state.x, state.z)}
        </p>
        {state.atBoundary && (
          <p role="alert" className="mt-1 rounded-lg bg-red-950/85 px-1.5 py-1 text-[10px] font-extrabold text-red-100">
            Đã tới ranh giới khu vực 5 km quanh quán — quay lại nhé!
          </p>
        )}
      </div>

      {mapOpen && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-2 backdrop-blur-[2px]"
          role="dialog" aria-modal="true" aria-label="Bản đồ thành phố 5 km quanh quán">
          <div className="anim-pop max-h-full w-full max-w-[560px] overflow-y-auto rounded-2xl border border-amber-100/25 bg-[#171208]/97 p-3 shadow-2xl">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-amber-50">Khu vực thành phố 5 km quanh quán</h2>
                <p className="text-xs font-semibold text-amber-100/70">
                  Quán ở góc ngã tư {streetNameEW(0)} × {streetNameNS(0)} · seed {settings.seed} ·
                  tỉ lệ nén để đi/lái được trong game
                </p>
              </div>
              <button type="button" aria-label="Đóng bản đồ" onClick={() => setMapOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/50 text-amber-50 ring-1 ring-amber-100/25">
                <X size={17} />
              </button>
            </div>
            <svg viewBox="0 0 320 320" className="mx-auto block w-full max-w-[380px] rounded-2xl bg-[#1d2a1e]"
              role="img" aria-label="Bản đồ lưới đường, vòng ranh giới 5 km, quán, vị trí của bạn và các điểm đến"
              onClick={(e) => {
                const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
                const mx = ((e.clientX - rect.left) / rect.width) * 320;
                const my = ((e.clientY - rect.top) / rect.height) * 320;
                const wx = (mx - 160) / mapScale;
                const wz = (my - 160) / mapScale;
                if (Math.hypot(wx, wz) <= CITY_RADIUS) {
                  state.waypoint = { x: wx, z: wz, label: districtName(wx, wz) };
                  setTick((t) => t + 1);
                }
              }}>
              <circle cx="160" cy="160" r="150" fill="#26331f" stroke="#ffb340" strokeWidth="2" strokeDasharray="6 4" />
              {gridLines.map((k) => {
                const [x1] = toMap(14 + k * ROAD_SPACING, 0);
                const [, y1] = toMap(0, 8.7 + k * ROAD_SPACING);
                return (
                  <g key={k} stroke="#4a5058" strokeWidth={k === 0 ? 3.4 : 1.6}>
                    <line x1={x1} y1="12" x2={x1} y2="308" />
                    <line x1="12" y1={y1} x2="308" y2={y1} />
                  </g>
                );
              })}
              {hasRiver(region, backdrop ?? "city") && (
                <path
                  d={Array.from({ length: 25 }, (_, i) => {
                    const wx = -320 + i * 26.6;
                    const [mx, my] = toMap(wx, riverZAt(settings.seed, wx));
                    return `${i === 0 ? "M" : "L"}${mx.toFixed(1)},${my.toFixed(1)}`;
                  }).join(" ")}
                  fill="none" stroke="#2a6b8a" strokeWidth="7" strokeLinecap="round" opacity="0.85" />
              )}
              {state.waypoint && (
                <line x1={playerMx} y1={playerMy}
                  x2={toMap(state.waypoint.x, state.waypoint.z)[0]}
                  y2={toMap(state.waypoint.x, state.waypoint.z)[1]}
                  stroke="#ffd93c" strokeWidth="2.4" strokeDasharray="5 4" />
              )}
              {pois.map((poi) => {
                const [mx, my] = toMap(poi.x, poi.z);
                return (
                  <g key={poi.id}>
                    <circle cx={mx} cy={my} r="7" fill={poi.color} stroke="#171208" strokeWidth="1.6" />
                    <text x={mx} y={my + 3.4} textAnchor="middle" fontSize="8.5">{poi.icon}</text>
                  </g>
                );
              })}
              <circle cx="160" cy="160" r="7" fill="#f0a63c" stroke="#171208" strokeWidth="2" />
              <text x="160" y="148" textAnchor="middle" fontSize="10" fontWeight="900" fill="#ffe9c4">QUÁN</text>
              {state.waypoint && (
                <text x={toMap(state.waypoint.x, state.waypoint.z)[0]}
                  y={toMap(state.waypoint.x, state.waypoint.z)[1] + 5}
                  textAnchor="middle" fontSize="15" fill="#ffd93c">★</text>
              )}
              <g transform={`translate(${playerMx},${playerMy}) rotate(${(-state.heading * 180 / Math.PI).toFixed(0)})`}>
                <path d="M0,-8 L5,6 L0,3 L-5,6 Z" fill="#ffffff" stroke="#2f9e5f" strokeWidth="1.8" />
              </g>
              <text x="160" y="24" textAnchor="middle" fontSize="10" fontWeight="800" fill="#ffe9c4">BẮC ↑</text>
              <text x="160" y="306" textAnchor="middle" fontSize="10" fontWeight="800" fill="#ffb340">Vòng ranh giới 5 km</text>
            </svg>
            <p className="mt-1 text-center text-[11px] font-semibold text-amber-100/70">
              Bấm lên bản đồ để đặt điểm đến ★ · thước tỉ lệ: vòng tròn = 5 km
              {compass !== null && <> · la bàn tới ★: {Math.round(((compass % 360) + 360) % 360)}°</>}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Điểm đến trong thành phố">
              {pois.map((poi) => (
                <button key={poi.id} type="button"
                  aria-label={`Đặt điểm đến ${poi.name}, cách ${formatDistance(Math.hypot(poi.x - state.x, poi.z - state.z))}`}
                  onClick={() => {
                    state.waypoint = { x: poi.x, z: poi.z, label: poi.name };
                    setTick((t) => t + 1);
                  }}
                  className={`rounded-full px-2.5 py-1.5 text-[11px] font-extrabold ${
                    state.waypoint?.label === poi.name
                      ? "bg-amber-500 text-[#2a1a05]" : "bg-black/50 text-amber-50 ring-1 ring-amber-100/25"
                  }`}>
                  {poi.icon} {poi.name} · {formatDistance(Math.hypot(poi.x - state.x, poi.z - state.z))}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-bold text-amber-100">
              <label className="flex flex-col gap-1">
                Seed thành phố
                <span className="flex gap-1">
                  <input value={seedText} onChange={(e) => setSeedText(e.target.value)}
                    inputMode="numeric" placeholder={String(settings.seed)}
                    aria-label="Nhập seed thành phố"
                    className="min-w-0 flex-1 rounded-lg border border-amber-100/25 bg-black/50 px-2 py-2 text-amber-50" />
                  <button type="button" onClick={applySeed}
                    className="px-btn bg-amber-500 px-2.5 text-[#2a1a05]">Áp dụng</button>
                </span>
              </label>
              <label className="flex flex-col gap-1">
                Kiểu miền
                <select value={settings.regionStyle} aria-label="Kiểu miền của thành phố"
                  onChange={(e) => updateCitySettings({
                    regionStyle: e.target.value as typeof settings.regionStyle,
                  })}
                  className="rounded-lg border border-amber-100/25 bg-black/50 px-2 py-2 text-amber-50">
                  <option value="auto">Theo cảnh đang chơi</option>
                  <option value="bac">Miền Bắc</option>
                  <option value="trung">Miền Trung</option>
                  <option value="nam">Miền Nam</option>
                  <option value="tay">Miền Tây (có kênh)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                Mật độ nhà/xe
                <select value={settings.density} aria-label="Mật độ nhà và xe"
                  onChange={(e) => updateCitySettings({ density: e.target.value as CityDensity })}
                  className="rounded-lg border border-amber-100/25 bg-black/50 px-2 py-2 text-amber-50">
                  <option value="sparse">Thưa</option>
                  <option value="normal">Vừa</option>
                  <option value="dense">Dày đặc</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                Chất lượng đồ họa
                <select value={settings.quality} aria-label="Chất lượng đồ họa thành phố"
                  onChange={(e) => updateCitySettings({ quality: e.target.value as CityQuality })}
                  className="rounded-lg border border-amber-100/25 bg-black/50 px-2 py-2 text-amber-50">
                  <option value="low">Thấp (máy yếu)</option>
                  <option value="medium">Vừa</option>
                  <option value="high">Cao (xa, nhiều xe)</option>
                </select>
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => regenerate()}
                className="px-btn flex items-center gap-1.5 bg-emerald-500 px-3.5 py-2.5 text-sm text-emerald-950">
                <RefreshCw size={16} /> Sinh bản đồ thành phố mới
              </button>
              <button type="button" onClick={goHome}
                className="px-btn flex items-center gap-1.5 bg-amber-500 px-3.5 py-2.5 text-sm text-[#2a1a05]">
                <Home size={16} /> Về quán ngay
              </button>
              {state.waypoint && (
                <button type="button" onClick={() => { state.waypoint = null; setTick((t) => t + 1); }}
                  className="px-btn bg-black/55 px-3.5 py-2.5 text-sm text-amber-50 ring-1 ring-amber-100/25">
                  Xóa điểm đến ★
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] font-semibold leading-relaxed text-amber-100/60">
              Sinh lại bản đồ chỉ đổi thành phố trên máy của bạn (lưu theo tài khoản trên máy này),
              không ảnh hưởng bàn nhậu của người chơi khác.
            </p>
          </div>
        </div>
      )}

      <div ref={joyRef} role="application" aria-label="Joystick di chuyển (hoặc phím WASD/mũi tên)"
        className="absolute bottom-16 left-3 z-30 h-28 w-28 touch-none rounded-full border border-amber-100/35 bg-black/45 backdrop-blur-sm"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); joyMove(e.clientX, e.clientY); }}
        onPointerMove={(e) => { if (e.buttons > 0) joyMove(e.clientX, e.clientY); }}
        onPointerUp={joyEnd} onPointerCancel={joyEnd}>
        <span className="absolute left-1/2 top-1/2 grid h-12 w-12 place-items-center rounded-full bg-amber-500/90 text-[#2a1a05] shadow-lg"
          style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}>
          <Footprints size={22} />
        </span>
      </div>

      <div className="absolute bottom-16 right-[76px] z-30 flex flex-col items-end gap-2">
        {targetLabel && (
          <button type="button" onClick={onAction}
            className="px-btn anim-pop flex items-center gap-2 bg-emerald-500 px-4 py-3 text-sm text-emerald-950 shadow-2xl">
            {state.riding ? <Bike size={18} /> : <Hand size={18} />} {targetLabel}
          </button>
        )}
        {state.waypoint && (
          <span className="flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5 text-xs font-extrabold text-amber-100 backdrop-blur-sm">
            <Navigation size={13} className="text-yellow-300"
              style={{ transform: `rotate(${compass ?? 0}deg)` }} />
            ★ {waypointDist !== null ? formatDistance(waypointDist) : ""}
          </span>
        )}
        <div className="flex gap-2">
          <button type="button" aria-label="Mở bản đồ thành phố 5 km" title="Bản đồ 5 km"
            onClick={() => setMapOpen(true)}
            className="flex h-12 w-12 flex-col items-center justify-center rounded-2xl bg-black/60 text-[8px] font-extrabold text-amber-50 shadow-lg ring-1 ring-amber-100/25 backdrop-blur-sm">
            <MapIcon size={19} /> Bản đồ
          </button>
          <button type="button" aria-pressed={state.run} aria-label="Chạy nhanh" title="Chạy nhanh (Shift)"
            onClick={() => { state.run = !state.run; setTick((t) => t + 1); }}
            className={`flex h-12 w-12 flex-col items-center justify-center rounded-2xl text-[8px] font-extrabold shadow-lg backdrop-blur-sm ${state.run ? "bg-amber-500 text-[#2a1a05]" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"}`}>
            <Zap size={19} /> Chạy
          </button>
          <button type="button" aria-label={`Đang ${skyLabel.toLowerCase()}, bấm để đổi ngày/hoàng hôn/đêm`} title="Ngày / hoàng hôn / đêm"
            onClick={onCycleSky}
            className="flex h-12 w-12 flex-col items-center justify-center rounded-2xl bg-black/60 text-[8px] font-extrabold text-amber-50 shadow-lg ring-1 ring-amber-100/25 backdrop-blur-sm">
            {skyMode === "night" ? <Moon size={19} /> : skyMode === "dusk" ? <Sunset size={19} /> : <Sun size={19} />}
            {skyLabel}
          </button>
          <button type="button" aria-label={`Thoát đi dạo, ${exitLabel.toLowerCase()}`} title={exitLabel}
            onClick={onExit}
            className="flex h-12 w-12 flex-col items-center justify-center rounded-2xl bg-black/60 text-[8px] font-extrabold text-amber-50 shadow-lg ring-1 ring-amber-100/25 backdrop-blur-sm">
            <X size={19} /> {exitLabel}
          </button>
        </div>
        <p className="hidden rounded-lg bg-black/50 px-2 py-1 text-[10px] font-semibold text-amber-100/85 backdrop-blur-sm sm:block">
          WASD/mũi tên đi · Shift chạy · kéo chuột xoay camera · E tương tác · đi khắp 5 km quanh quán
        </p>
      </div>
    </>
  );
}

/** HUD trong phòng VIP: sơ đồ phòng (sofa/bàn/TV/cửa/vị trí bạn) + joystick đi lại. */
export function VipRoomHud({ state, walking, roomLabel, timeLabel, guestLabel }: {
  state: RoamState;
  walking: boolean;
  roomLabel: string;
  timeLabel: string;
  guestLabel: string;
}) {
  const [, setTick] = useState(0);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const joyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const iv = window.setInterval(() => setTick((t) => t + 1), 200);
    return () => window.clearInterval(iv);
  }, []);
  const joyMove = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let dx = (clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    let dy = (clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    setKnob({ x: dx * 26, y: dy * 26 });
    state.moveX = dx;
    state.moveZ = -dy;
  };
  const joyEnd = () => { setKnob({ x: 0, y: 0 }); state.moveX = 0; state.moveZ = 0; };
  // sơ đồ phòng: x -5.5..5.5, z -4.25..4.25 (TV ở trên, cửa dưới phải)
  const px = walking ? ((state.x - VIP_ROOM_POS[0] + 5.5) / 11) * 100 : 44;
  const pz = walking ? ((state.z + 4.25) / 8.5) * 100 : 32;
  return (
    <>
      <div className="absolute left-2 top-14 z-20 w-36 rounded-2xl border border-yellow-200/35 bg-black/60 p-1.5 backdrop-blur-sm"
        aria-label="Sơ đồ phòng VIP">
        <div className="relative h-24 w-full overflow-hidden rounded-xl bg-[#241a10]">
          <span className="absolute left-[58%] top-[2%] rounded bg-sky-600 px-1 text-[7px] font-black text-white">TV KARAOKE</span>
          <span className="absolute left-[8%] top-[2%] rounded bg-amber-700 px-1 text-[7px] font-black text-white">CỬA SỔ</span>
          <span className="absolute left-[24%] top-[24%] h-[16%] w-[46%] rounded bg-[#3a629c]" aria-hidden="true" />
          <span className="absolute left-[24%] top-[24%] px-1 text-[7px] font-black text-white">SOFA</span>
          <span className="absolute left-[38%] top-[46%] h-[15%] w-[20%] rounded-full bg-[#8a6238]" aria-hidden="true" />
          <span className="absolute left-[40%] top-[49%] text-[7px] font-black text-white">BÀN</span>
          <span className="absolute right-[2%] top-[52%] rounded bg-[#5a4632] px-1 text-[7px] font-black text-amber-100">MINIBAR</span>
          <span className="absolute bottom-[2%] right-[14%] rounded bg-yellow-500 px-1 text-[7px] font-black text-yellow-950">CỬA</span>
          <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-[3px] ring-emerald-500"
            style={{ left: `${px}%`, top: `${pz}%` }} title="Bạn" />
        </div>
        <p className="mt-1 px-0.5 text-[10px] font-extrabold leading-tight text-yellow-100">{roomLabel}</p>
        <p className="px-0.5 text-[10px] font-semibold text-amber-100/80">{timeLabel} · {guestLabel}</p>
      </div>
      {walking && (
        <div ref={joyRef} role="application" aria-label="Joystick đi lại trong phòng VIP"
          className="absolute bottom-16 left-3 z-30 grid h-28 w-28 touch-none place-items-center rounded-full border border-yellow-200/40 bg-black/45 backdrop-blur-sm"
          onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); joyMove(e.clientX, e.clientY); }}
          onPointerMove={(e) => { if (e.buttons > 0) joyMove(e.clientX, e.clientY); }}
          onPointerUp={joyEnd} onPointerCancel={joyEnd}>
          <span className="pointer-events-none absolute text-[9px] font-extrabold text-amber-100/70">ĐI TRONG PHÒNG</span>
          <span className="pointer-events-none grid h-12 w-12 place-items-center rounded-full bg-yellow-500/90 text-yellow-950 shadow-lg"
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}>
            <Footprints size={20} />
          </span>
        </div>
      )}
    </>
  );
}

export const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string; hint: string }> = [
  { id: "free", label: "Tự do", hint: "Xoay quanh quán" },
  { id: "pov", label: "POV", hint: "Mắt nhân vật, kéo để nhìn quanh" },
  { id: "owner", label: "Chủ quán", hint: "Từ bếp/quầy nhìn ra bàn" },
  { id: "neighbor", label: "Bàn bên", hint: "Ngồi bàn kế bên nhìn sang" },
  { id: "character", label: "Nhân vật", hint: "Sau vai nhân vật" },
  { id: "top", label: "Trên cao", hint: "Nhìn toàn cảnh từ trên" },
  { id: "street", label: "Góc phố", hint: "Quán ở góc ngã tư, đèn xanh đỏ và xe qua lại" },
  { id: "viptable", label: "Bàn VIP", hint: "Sofa, bàn, món ăn và bạn nhậu trong phòng" },
  { id: "karaoke", label: "Karaoke/TV", hint: "TV lời bài hát, loa và mic trong phòng VIP" },
];
/** Góc camera khi đang ở trong phòng VIP (không có góc phố/chủ quán). */
export const VIP_CAMERA_PRESETS: CameraPreset[] = ["free", "pov", "character", "viptable", "karaoke", "top"];
const CAMERA_ICONS = { free: Orbit, pov: Eye, owner: ChefHat, neighbor: Users, character: UserRound, top: LayoutGrid, street: TrafficCone, viptable: UtensilsCrossed, karaoke: Mic } as const;

/** Menu icon chọn góc camera. Menu render qua portal cố định trên cùng:
 * dock chức năng có overflow cuộn nên menu absolute bên trong bị cắt mất
 * (bấm Camera chỉ thấy nút đổi thành X, không thấy lựa chọn). */
export function CameraDock({ preset, onChange, vipMode = false }: {
  preset: CameraPreset; onChange: (p: CameraPreset) => void;
  /** Đang trong phòng VIP: chỉ hiện góc camera trong phòng. */
  vipMode?: boolean;
}) {
  const presets = vipMode
    ? CAMERA_PRESETS.filter((c) => VIP_CAMERA_PRESETS.includes(c.id))
    : CAMERA_PRESETS.filter((c) => c.id !== "viptable" && c.id !== "karaoke");
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ right: number; bottom: number }>({ right: 12, bottom: 84 });

  const toggle = () => {
    if (!open) {
      const r = btnRef.current?.getBoundingClientRect();
      if (r) {
        // Neo menu ngay trên nút, kẹp trong màn hình (không bị cắt bởi mép/scrollbar).
        const menuW = Math.min(320, window.innerWidth - 16);
        const right = Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - menuW - 8));
        const bottom = Math.max(8, window.innerHeight - r.top + 8);
        setPos({ right, bottom });
      }
    }
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative shrink-0">
      <button ref={btnRef} type="button" aria-expanded={open} aria-haspopup="menu"
        aria-label={open ? "Đóng menu camera" : "Chọn góc camera"} title="Chọn góc camera"
        onClick={toggle}
        className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl text-[9px] font-extrabold shadow-lg backdrop-blur-sm ${
          open ? "bg-amber-500 text-[#2a1a05]" : "bg-black/60 text-amber-50 ring-1 ring-amber-100/25"
        }`}>
        <Camera size={21} />
        Camera
      </button>
      {open && createPortal(
        <>
          <button type="button" aria-label="Đóng menu camera" onClick={() => setOpen(false)}
            className="fixed inset-0 z-[90] cursor-default bg-black/35" />
          <div className="anim-pop fixed z-[95] w-[min(320px,calc(100vw-16px))] rounded-2xl border border-amber-100/30 bg-[#171208]/97 p-2.5 shadow-2xl backdrop-blur-md"
            style={{ right: pos.right, bottom: pos.bottom, maxHeight: "calc(100dvh - 24px)", overflowY: "auto" }}
            role="menu" aria-label="Các góc camera">
            <div className="mb-1.5 flex items-center gap-2 px-1">
              <Camera size={16} className="text-amber-400" />
              <b className="flex-1 text-sm text-amber-50">Góc camera</b>
              <button type="button" aria-label="Đặt lại góc nhìn tự do" title="Đặt lại góc nhìn"
                onClick={() => { onChange("free"); setOpen(false); }}
                className="flex items-center gap-1 rounded-lg bg-black/50 px-2 py-1.5 text-[11px] font-extrabold text-amber-100 ring-1 ring-amber-100/25">
                <RefreshCw size={13} /> Đặt lại
              </button>
              <button type="button" aria-label="Đóng menu camera" title="Đóng"
                onClick={() => setOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-lg bg-red-700 text-white">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {presets.map(({ id, label, hint }) => {
                const Icon = CAMERA_ICONS[id];
                return (
                  <button key={id} type="button" role="menuitemradio" aria-checked={preset === id}
                    aria-label={`Góc camera ${label}: ${hint}`} title={hint}
                    onClick={() => { onChange(id); setOpen(false); }}
                    className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-xs font-extrabold ${
                      preset === id ? "bg-amber-500 text-[#2a1a05]" : "bg-black/45 text-amber-50 ring-1 ring-amber-100/20"
                    }`}>
                    <Icon size={20} />
                    {label}
                    {preset === id && <span className="text-[9px] font-black">● ĐANG DÙNG</span>}
                  </button>
                );
              })}
            </div>
            <p className="px-1 pt-1.5 text-center text-[10px] font-semibold text-amber-100/65">
              {CAMERA_PRESETS.find((c) => c.id === preset)?.hint} · chạm ngoài hoặc Esc để đóng
            </p>
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}

export interface SceneVisual {
  regionId?: string;
  facade: string;
  awning: string;
  sky: string;
  accent: string;
  backdrop: string;
  photoUrls?: Array<string | null>;
  /** Cảnh quán chủ chọn + nâng cấp/vật liệu/tuân thủ hiện trong 3D. */
  styleId?: string;
  signText?: string;
  signBg?: string;
  signFg?: string;
  tableColor?: string;
  chairColor?: string;
  lightColor?: string;
  kitchenSide?: -1 | 1;
  cameraPos?: [number, number, number];
  cameraTarget?: [number, number, number];
  layoutMode?: "inside" | "mixed" | "sidewalk";
  boundaryOn?: boolean;
  upgradeLevels?: Partial<Record<string, number>>;
}

export interface SceneOptions {
  tierIndex: number;
  tierName: string;
  customerMode: boolean;
  visual?: SceneVisual;
  roam?: boolean;
  roamState?: RoamState;
  /** Chủ đề đồng phục nhân viên do chủ quán chọn. */
  uniformTheme?: UniformTheme;
  /** Đang ở phòng VIP (tên hạng phòng) — cảnh chuyển vào phòng riêng. */
  vipTier?: string | null;
  /** Bối cảnh phòng VIP (skyline/neon/tropical/beach/classic/executive/birthday/hoian/mekong/sen). */
  vipThemeId?: string;
  vipThemeName?: string;
  /** Phong cách nhân viên VIP riêng: nữ glamorous hoặc nam lịch lãm. */
  vipServerStyle?: "nu" | "nam";
  vipServerColor?: string;
  vipLight?: VipLightMode;
  /** Chủ quán có cho cô Tư vào bán trong quán không (false = chỉ vỉa hè/tạp hoá/ngã tư). */
  lotterySellerAllowed?: boolean;
}

/* ================= Thành phố sinh theo seed + ngã tư góc quán ================= */

const SHOP_SIGNS: Record<string, string[]> = {
  bac: ["BIA HƠI", "PHỞ GIA TRUYỀN", "CÀ PHÊ", "BÁNH CUỐN", "TẠP HÓA", "SỬA XE", "TRÀ ĐÁ", "BÚN CHẢ"],
  trung: ["BÚN BÒ", "MÌ QUẢNG", "CÀ PHÊ MUỐI", "HẢI SẢN", "BÁNH BÈO", "TẠP HÓA", "CHÈ HUẾ", "SỬA XE"],
  nam: ["CƠM TẤM", "HỦ TIẾU", "CÀ PHÊ SỮA ĐÁ", "ỐC ĐÊM", "TẠP HÓA", "SỬA XE", "BÁNH MÌ", "TRÀ SỮA"],
  tay: ["LẨU MẮM", "CÁ KHO", "CÀ PHÊ VƯỜN", "BÁNH XÈO", "TẠP HÓA", "SỬA XE", "CHÈ BƯỞI", "HỦ TIẾU"],
};
const SHOP_COLORS = ["#f2dfae", "#d9e8d8", "#f6d8c0", "#d8e6f2", "#ead9c2", "#f8e8c8", "#cfe0d8", "#f0d8b8"];

function signTexture(text: string, bg: string, fg = "#ffffff"): THREE.CanvasTexture {
  return canvasTexture(512, 96, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(255,255,255,0.65)"; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = fg;
    g.font = "900 52px 'Be Vietnam Pro', sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, w / 2, h / 2 + 2);
  });
}

/** Nhà phố mặt tiền có biển hiệu, mái hiên, ban công, cửa sổ sáng — không đen sì. */
function buildShophouse(
  w: number, floors: number, color: string, sign: string, signBg: string, night: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const h = floors * 1.55 + 0.6;
  g.add(box(w, h, 2.6, mat(color, 0.9), 0, h / 2, -1.3));
  g.add(box(w + 0.24, 0.22, 2.85, mat("#8a5a44", 0.9), 0, h + 0.1, -1.3)); // mái
  g.add(box(w * 0.34, 0.55, 0.8, mat("#9aa1ab", 0.6, 0.4), w * 0.24, h + 0.45, -1.5)); // bồn nước
  // tầng trệt: cửa cuốn / kính + biển hiệu phát sáng
  g.add(box(w * 0.86, 1.35, 0.1, mat("#2c3a44", 0.35, 0.3), 0, 0.72, 0.03));
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.94, 0.52, 0.12),
    new THREE.MeshStandardMaterial({
      map: signTexture(sign, signBg), roughness: 0.6,
      emissive: "#ffffff", emissiveMap: signTexture(sign, signBg),
      emissiveIntensity: night ? 0.55 : 0.1,
    }),
  );
  signMesh.position.set(0, 1.72, 0.08);
  g.add(signMesh);
  const awning = box(w * 0.92, 0.05, 0.85, mat(signBg, 0.9), 0, 1.42, 0.42);
  awning.rotation.x = 0.32;
  g.add(awning);
  // tầng trên: cửa sổ + ban công + cục nóng điều hòa
  for (let f = 1; f < floors; f++) {
    const y = 0.6 + f * 1.55 + 0.55;
    const cols = Math.max(2, Math.floor(w / 1.1));
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + (c + 0.5) * (w / cols);
      const lit = (f * 3 + c) % 3 !== 0;
      const pane = box(0.62, 0.92, 0.07, lit
        ? new THREE.MeshStandardMaterial({ color: "#6b4a1e", emissive: "#ffb45e", emissiveIntensity: night ? 0.8 : 0.2, roughness: 0.4 })
        : mat("#7fa8c9", 0.25, 0.2), x, y, 0.04);
      pane.castShadow = false;
      g.add(pane);
    }
    g.add(box(w * 0.9, 0.09, 0.55, mat("#b8a888", 0.9), 0, y - 0.62, 0.28)); // sàn ban công
    g.add(box(w * 0.9, 0.05, 0.05, mat("#3d434d", 0.6, 0.5), 0, y - 0.18, 0.52));
    g.add(box(w * 0.9, 0.34, 0.03, mat("#4a5058", 0.7), 0, y - 0.4, 0.52));
    g.add(box(0.5, 0.38, 0.24, mat("#c9cdd4", 0.55, 0.4), w * 0.36, y - 0.3, 0.16)); // điều hòa
  }
  return g;
}

function buildStreetTree(scale = 1, sway?: THREE.Group[]): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.11, 0.17, 2.6, mat("#4a3a28", 0.95), 0, 1.3, 0, 9));
  const top = new THREE.Group();
  top.position.y = 2.6;
  const greens = ["#2e6b3a", "#3a7d44", "#47854a", "#2a5d33"];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    top.add(ball(0.72 + (i % 3) * 0.18, mat(greens[i % greens.length] ?? "#2e6b3a", 0.95),
      Math.cos(a) * 0.62, 0.55 + (i % 3) * 0.34, Math.sin(a) * 0.62, 0.82));
  }
  g.add(top);
  if (sway) sway.push(top);
  g.scale.setScalar(scale);
  return g;
}

function buildLampPost(night: boolean, armDir = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.045, 0.06, 4.4, mat("#3d434d", 0.55, 0.6), 0, 2.2, 0, 8));
  const arm = cyl(0.03, 0.03, 1.15, mat("#3d434d", 0.55, 0.6), armDir * 0.55, 4.38, 0, 6);
  arm.rotation.z = Math.PI / 2 - 0.12 * armDir;
  g.add(arm);
  const head = ball(0.11, new THREE.MeshStandardMaterial({
    color: "#6b5a2e", emissive: "#ffd9a0", emissiveIntensity: night ? 2.4 : 0.25, roughness: 0.4,
  }), armDir * 1.1, 4.32, 0, 0.75);
  g.add(head);
  if (night) {
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getSteamTexture(), transparent: true, depthWrite: false, opacity: 0.4, color: "#ffd9a0",
    }));
    glow.position.set(armDir * 1.1, 4.28, 0);
    glow.scale.set(1.5, 1.0, 1);
    g.add(glow);
  }
  return g;
}

/** Cột đèn giao thông 3 màu + đèn người đi bộ. */
function buildTrafficLight(
  refs: SceneRefs, x: number, z: number, faceAngle: number, axis: "EW" | "NS",
) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = faceAngle;
  g.add(cyl(0.05, 0.065, 3.5, mat("#2e333b", 0.55, 0.6), 0, 1.75, 0, 8));
  const arm = cyl(0.035, 0.035, 1.7, mat("#2e333b", 0.55, 0.6), 0, 3.48, 0.8, 6);
  arm.rotation.x = Math.PI / 2;
  g.add(arm);
  const head = box(0.34, 0.98, 0.26, mat("#1d2026", 0.6), 0, 3.0, 1.6, 0.03);
  g.add(head);
  const lampDefs: Array<{ color: "red" | "yellow" | "green"; y: number; hex: string }> = [
    { color: "red", y: 3.32, hex: "#ff3b30" },
    { color: "yellow", y: 3.0, hex: "#ffcc00" },
    { color: "green", y: 2.68, hex: "#2ee66b" },
  ];
  for (const def of lampDefs) {
    const m = new THREE.MeshStandardMaterial({
      color: "#222222", emissive: def.hex, emissiveIntensity: 0.08, roughness: 0.35,
    });
    refs.lightLamps.push({ axis, color: def.color, mat: m });
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.115, 20), m);
    lamp.position.set(0, def.y, 1.735);
    g.add(lamp);
    const visor = box(0.3, 0.05, 0.22, mat("#1d2026", 0.6), 0, def.y + 0.13, 1.72);
    visor.rotation.x = 0.35;
    g.add(visor);
  }
  // đèn người đi bộ trên cột
  const pedHead = box(0.3, 0.62, 0.2, mat("#1d2026", 0.6), 0, 2.05, 0.16, 0.02);
  g.add(pedHead);
  const stopMat = new THREE.MeshStandardMaterial({ color: "#2a0f0f", emissive: "#ff5a4a", emissiveIntensity: 0.1 });
  const walkMat = new THREE.MeshStandardMaterial({ color: "#0f2a16", emissive: "#2ee66b", emissiveIntensity: 0.1 });
  refs.pedLamps.push({ axis, walk: walkMat, stop: stopMat });
  const stopLamp = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), stopMat);
  stopLamp.position.set(0, 2.2, 0.265);
  g.add(stopLamp);
  const walkLamp = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), walkMat);
  walkLamp.position.set(0, 1.9, 0.265);
  g.add(walkLamp);
  return g;
}

/** Chu kỳ đèn: NS xanh 9 → vàng 2 → đỏ chung 1 → EW xanh 9 → vàng 2 → đỏ chung 1. */
function lightPhase(t: number): { EW: "red" | "yellow" | "green"; NS: "red" | "yellow" | "green"; remain: number } {
  const c = ((t % 24) + 24) % 24;
  if (c < 9) return { NS: "green", EW: "red", remain: Math.ceil(9 - c) };
  if (c < 11) return { NS: "yellow", EW: "red", remain: Math.ceil(11 - c) };
  if (c < 12) return { NS: "red", EW: "red", remain: 1 };
  if (c < 21) return { EW: "green", NS: "red", remain: Math.ceil(21 - c) };
  if (c < 23) return { EW: "yellow", NS: "red", remain: Math.ceil(23 - c) };
  return { EW: "red", NS: "red", remain: 1 };
}

/* ---------- tuyến xe qua ngã tư ---------- */
function routePoints(pts: Array<[number, number]>): { points: THREE.Vector3[]; cum: number[]; total: number } {
  const points = pts.map(([x, z]) => new THREE.Vector3(x, -0.1, z));
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as THREE.Vector3;
    const b = points[i] as THREE.Vector3;
    cum.push((cum[i - 1] ?? 0) + a.distanceTo(b));
  }
  return { points, cum, total: cum[cum.length - 1] ?? 0 };
}
function curvePts(
  from: [number, number], ctrl: [number, number], to: [number, number], n = 9,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * from[0] + 2 * u * t * ctrl[0] + t * t * to[0],
      u * u * from[1] + 2 * u * t * ctrl[1] + t * t * to[1],
    ]);
  }
  return out;
}
function makeRoute(
  id: string, axis: "EW" | "NS", pts: Array<[number, number]>,
  stopAt: [number, number], turn?: { from: [number, number]; to: [number, number] },
): TrafficRoute {
  const { points, cum, total } = routePoints(pts);
  const distAt = (target: [number, number]) => {
    let best = 0;
    let bestD = Infinity;
    points.forEach((p, i) => {
      const d = Math.hypot(p.x - target[0], p.z - target[1]);
      if (d < bestD) { bestD = d; best = cum[i] ?? 0; }
    });
    return best;
  };
  return {
    id, laneKey: id[0] ?? "E", axis, points, cum, total,
    stopDist: distAt(stopAt),
    turnStart: turn ? distAt(turn.from) : -1,
    turnEnd: turn ? distAt(turn.to) : -1,
  };
}
function buildRoutes(threeWay: boolean): TrafficRoute[] {
  const E = 10.45; const W = 6.95; const S = 12.25; const N = 15.75;
  const routes: TrafficRoute[] = [
    makeRoute("E-thang", "EW", [[-52, E], [52, E]], [8.9, E]),
    makeRoute("W-thang", "EW", [[52, W], [-52, W]], [19.1, W]),
    makeRoute("N-thang", "NS", [[N, 52], [N, -40]], [N, 13.9]),
    makeRoute("E-phai", "EW", [[-52, E], [9.5, E], ...curvePts([9.5, E], [S, E], [S, 13.4]), [S, 52]], [8.9, E], { from: [9.5, E], to: [S, 13.4] }),
    makeRoute("E-trai", "EW", [[-52, E], [12.6, E], ...curvePts([12.6, E], [N, E], [N, 7.4]), [N, -40]], [8.9, E], { from: [12.6, E], to: [N, 7.4] }),
    makeRoute("W-phai", "EW", [[52, W], [18.6, W], ...curvePts([18.6, W], [N, W], [N, 4.0]), [N, -40]], [19.1, W], { from: [18.6, W], to: [N, 4.0] }),
    makeRoute("W-trai", "EW", [[52, W], [15.4, W], ...curvePts([15.4, W], [S, W], [S, 9.9]), [S, 52]], [19.1, W], { from: [15.4, W], to: [S, 9.9] }),
    makeRoute("N-phai", "NS", [[N, 52], [N, 13.6], ...curvePts([N, 13.6], [N, E], [18.8, E]), [52, E]], [N, 13.9], { from: [N, 13.6], to: [18.8, E] }),
    makeRoute("N-trai", "NS", [[N, 52], [N, 10.0], ...curvePts([N, 10.0], [N, W], [12.8, W]), [-52, W]], [N, 13.9], { from: [N, 10.0], to: [12.8, W] }),
  ];
  if (!threeWay) {
    routes.push(
      makeRoute("S-thang", "NS", [[S, -40], [S, 52]], [S, 3.6]),
      makeRoute("S-phai", "NS", [[S, -40], [S, 4.2], ...curvePts([S, 4.2], [S, W], [9.4, W]), [-52, W]], [S, 3.6], { from: [S, 4.2], to: [9.4, W] }),
      makeRoute("S-trai", "NS", [[S, -40], [S, 7.6], ...curvePts([S, 7.6], [S, E], [15.2, E]), [52, E]], [S, 3.6], { from: [S, 7.6], to: [15.2, E] }),
    );
  }
  return routes;
}
function routePos(route: TrafficRoute, dist: number): { pos: THREE.Vector3; heading: number } {
  const d = Math.max(0, Math.min(route.total, dist));
  let i = 1;
  while (i < route.cum.length - 1 && (route.cum[i] ?? 0) < d) i++;
  const a = route.points[i - 1] as THREE.Vector3;
  const b = route.points[i] as THREE.Vector3;
  const segLen = Math.max(0.0001, (route.cum[i] ?? 0) - (route.cum[i - 1] ?? 0));
  const t = (d - (route.cum[i - 1] ?? 0)) / segLen;
  const pos = new THREE.Vector3().lerpVectors(a, b, t);
  const heading = Math.atan2(b.x - a.x, b.z - a.z);
  return { pos, heading };
}

/* ---------- chunk thành phố (InstancedMesh, LOD theo khoảng cách) ---------- */
const cityShared = {
  bodyGeo: null as THREE.BoxGeometry | null,
  planeGeo: null as THREE.PlaneGeometry | null,
  bodyMat: null as THREE.MeshStandardMaterial | null,
  roofMat: null as THREE.MeshStandardMaterial | null,
  signMat: null as THREE.MeshBasicMaterial | null,
  windowMat: null as THREE.MeshBasicMaterial | null,
  treeMat: null as THREE.MeshStandardMaterial | null,
  trunkMat: null as THREE.MeshStandardMaterial | null,
  roadMat: null as THREE.MeshStandardMaterial | null,
  curbMat: null as THREE.MeshStandardMaterial | null,
  dashMat: null as THREE.MeshBasicMaterial | null,
};
function sharedCity() {
  if (!cityShared.bodyGeo) {
    cityShared.bodyGeo = new THREE.BoxGeometry(1, 1, 1);
    cityShared.planeGeo = new THREE.PlaneGeometry(1, 1);
    cityShared.bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
    cityShared.roofMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    // basic material: biển hiệu/cửa sổ luôn có màu, không bao giờ đen sì
    cityShared.signMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    cityShared.windowMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    cityShared.treeMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    cityShared.trunkMat = new THREE.MeshStandardMaterial({ color: "#4a3a28", roughness: 0.95 });
    cityShared.roadMat = new THREE.MeshStandardMaterial({ color: "#34383f", roughness: 0.6 });
    cityShared.curbMat = new THREE.MeshStandardMaterial({ color: "#9a9184", roughness: 0.9 });
    cityShared.dashMat = new THREE.MeshBasicMaterial({ color: "#e8d98a" });
  }
  return cityShared;
}

interface CityCtx {
  seed: number; region: string; backdrop: string; density: CityDensity; night: boolean;
}

function buildCityChunk(ctx: CityCtx, bx: number, bz: number, detail: number): THREE.Group {
  const g = new THREE.Group();
  if (bx === -1 && bz === -1) return g; // lô quán: cảnh chi tiết riêng, không phủ nền/đường
  const shared = sharedCity();
  // mặt đường + bó vỉa + vạch tim theo chunk: đi tới đâu đường tới đó trong 5 km
  {
    const roadGeo = shared.planeGeo as THREE.PlaneGeometry;
    const mkStrip = (w: number, d: number, x: number, z: number, material: THREE.Material, y: number) => {
      const m = new THREE.Mesh(roadGeo, material);
      m.rotation.x = -Math.PI / 2;
      m.scale.set(w, d, 1);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      g.add(m);
    };
    const westX = roadX(bx);
    const southZ = roadZ(bz);
    const midX = roadX(bx) + ROAD_SPACING / 2;
    const midZ = roadZ(bz) + ROAD_SPACING / 2;
    mkStrip(ROAD_WIDTH, ROAD_SPACING, westX, midZ, shared.roadMat as THREE.Material, -0.15);
    mkStrip(ROAD_SPACING, ROAD_WIDTH, midX, southZ, shared.roadMat as THREE.Material, -0.145);
    mkStrip(0.34, ROAD_SPACING, westX + ROAD_WIDTH / 2 + 0.17, midZ, shared.curbMat as THREE.Material, -0.07);
    mkStrip(0.34, ROAD_SPACING, westX - ROAD_WIDTH / 2 - 0.17, midZ, shared.curbMat as THREE.Material, -0.07);
    mkStrip(ROAD_SPACING, 0.34, midX, southZ + ROAD_WIDTH / 2 + 0.17, shared.curbMat as THREE.Material, -0.07);
    mkStrip(ROAD_SPACING, 0.34, midX, southZ - ROAD_WIDTH / 2 - 0.17, shared.curbMat as THREE.Material, -0.07);
    const dashDummy = new THREE.Object3D();
    const dashList: THREE.Matrix4[] = [];
    for (let dIdx = -1; dIdx <= 1; dIdx++) {
      dashDummy.rotation.set(-Math.PI / 2, 0, 0);
      dashDummy.scale.set(0.16, 2.4, 1);
      dashDummy.position.set(westX, -0.1, midZ + dIdx * 8.5);
      dashDummy.updateMatrix();
      dashList.push(dashDummy.matrix.clone());
      dashDummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      dashDummy.position.set(midX + dIdx * 8.5, -0.1, southZ);
      dashDummy.updateMatrix();
      dashList.push(dashDummy.matrix.clone());
    }
    const chunkDashes = new THREE.InstancedMesh(
      roadGeo, shared.dashMat as THREE.MeshBasicMaterial, dashList.length);
    dashList.forEach((m, i) => chunkDashes.setMatrixAt(i, m));
    g.add(chunkDashes);
  }
  const buildings = blockBuildings(ctx.seed, ctx.region, ctx.backdrop, ctx.density, bx, bz);
  const x0 = roadX(bx) + ROAD_WIDTH / 2;
  const z0 = roadZ(bz) + ROAD_WIDTH / 2;
  const blockW = ROAD_SPACING - ROAD_WIDTH;
  // nền block: vỉa hè sáng màu (không đen)
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(blockW + 1.6, blockW + 1.6),
    mat("#8a7a66", 0.95),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(x0 + blockW / 2, -0.06, z0 + blockW / 2);
  ground.receiveShadow = true;
  g.add(ground);
  if (buildings.length === 0) return g;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const bodies = new THREE.InstancedMesh(shared.bodyGeo as THREE.BoxGeometry, shared.bodyMat as THREE.MeshStandardMaterial, buildings.length);
  const roofs = new THREE.InstancedMesh(shared.bodyGeo as THREE.BoxGeometry, shared.roofMat as THREE.MeshStandardMaterial, buildings.length);
  const signs = new THREE.InstancedMesh(shared.bodyGeo as THREE.BoxGeometry, shared.signMat as THREE.MeshBasicMaterial, buildings.length);
  const awnings = new THREE.InstancedMesh(shared.bodyGeo as THREE.BoxGeometry, shared.roofMat as THREE.MeshStandardMaterial, buildings.length);
  const windowMats: THREE.Matrix4[] = [];
  const windowColors: THREE.Color[] = [];
  const treeMats: THREE.Matrix4[] = [];
  const trunkMats: THREE.Matrix4[] = [];

  buildings.forEach((b, i) => {
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(b.x, b.h / 2 - 0.05, b.z);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    bodies.setMatrixAt(i, dummy.matrix);
    bodies.setColorAt(i, color.set(b.color));
    dummy.position.set(b.x, b.h + 0.08, b.z);
    dummy.scale.set(b.w + 0.22, 0.2, b.d + 0.22);
    dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
    roofs.setColorAt(i, color.set(b.roofColor));
    const isShop = b.kind === "shop";
    dummy.position.set(b.x, isShop ? 1.78 : -2, b.z + b.d / 2 + 0.07);
    dummy.scale.set(b.w * 0.92, 0.44, 0.1);
    dummy.updateMatrix();
    signs.setMatrixAt(i, dummy.matrix);
    signs.setColorAt(i, color.set(b.signColor));
    dummy.position.set(b.x, isShop ? 1.45 : -2, b.z + b.d / 2 + 0.38);
    dummy.scale.set(b.w * 0.9, 0.05, 0.8);
    dummy.rotation.x = 0.3;
    dummy.updateMatrix();
    awnings.setMatrixAt(i, dummy.matrix);
    awnings.setColorAt(i, color.set(b.signColor).multiplyScalar(0.75));
    dummy.rotation.x = 0;

    if (b.kind === "park") {
      const rng = rngFrom(b.seed);
      for (let tIdx = 0; tIdx < 9; tIdx++) {
        const tx = b.x + (rng() - 0.5) * (b.w - 2);
        const tz = b.z + (rng() - 0.5) * (b.d - 2);
        dummy.position.set(tx, 1.0, tz);
        dummy.scale.set(0.16, 2.0, 0.16);
        dummy.updateMatrix();
        trunkMats.push(dummy.matrix.clone());
        dummy.position.set(tx, 2.7 + rng() * 0.5, tz);
        const sc = 1.5 + rng() * 0.9;
        dummy.scale.set(sc, sc * 0.92, sc);
        dummy.updateMatrix();
        treeMats.push(dummy.matrix.clone());
      }
    }
    // cửa sổ mặt tiền + mặt hông (chi tiết giảm theo LOD)
    if (detail >= 1 && b.floors > 0) {
      const rng = rngFrom(b.seed ^ 0x51ab);
      const cols = Math.max(2, Math.floor(b.w / 1.05));
      const step = detail >= 2 ? 1 : 2;
      for (let f = 1; f < b.floors; f += step) {
        const y = 0.6 + f * 1.55 + 0.5;
        for (let c = 0; c < cols; c++) {
          const lit = rng() < b.litRatio;
          dummy.position.set(b.x - b.w / 2 + (c + 0.5) * (b.w / cols), y, b.z + b.d / 2 + 0.03);
          dummy.scale.set(0.58, 0.85, 1);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          windowMats.push(dummy.matrix.clone());
          windowColors.push(new THREE.Color(lit ? "#ffd9a0" : "#5d7a94"));
          if (detail >= 2) {
            dummy.position.set(b.x + b.w / 2 + 0.03, y, b.z - b.d / 2 + (c + 0.5) * (b.d / cols));
            dummy.rotation.set(0, Math.PI / 2, 0);
            dummy.updateMatrix();
            windowMats.push(dummy.matrix.clone());
            windowColors.push(new THREE.Color(rng() < b.litRatio ? "#ffd9a0" : "#5d7a94"));
            dummy.rotation.set(0, 0, 0);
          }
        }
      }
    }
  });
  bodies.castShadow = detail >= 2;
  bodies.receiveShadow = true;
  g.add(bodies, roofs, signs, awnings);
  if (windowMats.length > 0) {
    const windows = new THREE.InstancedMesh(
      shared.planeGeo as THREE.PlaneGeometry,
      shared.windowMat as THREE.MeshBasicMaterial, windowMats.length);
    windowMats.forEach((m, i) => {
      windows.setMatrixAt(i, m);
      windows.setColorAt(i, windowColors[i] as THREE.Color);
    });
    g.add(windows);
  }
  if (treeMats.length > 0) {
    const trees = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.62, 10, 8), shared.treeMat as THREE.MeshStandardMaterial, treeMats.length);
    treeMats.forEach((m, i) => {
      trees.setMatrixAt(i, m);
      trees.setColorAt(i, color.set(i % 2 ? "#2e6b3a" : "#47854a"));
    });
    trees.castShadow = detail >= 2;
    g.add(trees);
    const trunks = new THREE.InstancedMesh(
      shared.bodyGeo as THREE.BoxGeometry, shared.trunkMat as THREE.MeshStandardMaterial, trunkMats.length);
    trunkMats.forEach((m, i) => trunks.setMatrixAt(i, m));
    g.add(trunks);
  }
  return g;
}

function disposeChunk(g: THREE.Group) {
  g.traverse((obj) => {
    const inst = obj as THREE.InstancedMesh;
    if (inst.isInstancedMesh) inst.dispose();
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && mesh.geometry !== cityShared.bodyGeo && mesh.geometry !== cityShared.planeGeo) {
      mesh.geometry.dispose();
    }
  });
}


/** Tạp hoá Cô Sáu ngay đối diện quán, bên kia đường ngang (mặt tiền z≈13,4). */
function buildTapHoa(night: boolean): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, 0, 15.55);
  g.rotation.y = Math.PI; // mặt tiền quay về quán (-z)
  const wall = mat("#f6d8a8", 0.9);
  g.add(box(6.6, 4.9, 4.4, wall, 0, 2.45, -2.2));
  g.add(box(6.9, 0.24, 4.7, mat("#8a5a44", 0.9), 0, 5.0, -2.2));
  // tầng trên: cửa sổ + ban công
  for (const x of [-2.1, 0, 2.1]) {
    const pane = box(1.0, 1.15, 0.08, new THREE.MeshStandardMaterial({
      color: "#6b4a1e", emissive: "#ffb45e", emissiveIntensity: night ? 1.1 : 0.25, roughness: 0.4,
    }), x, 3.95, 0.03);
    pane.castShadow = false;
    g.add(pane);
  }
  g.add(box(6.2, 0.09, 0.6, mat("#b8a888", 0.9), 0, 3.28, 0.3));
  // biển hiệu lớn phát sáng
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(6.3, 0.85, 0.14),
    new THREE.MeshStandardMaterial({
      map: signTexture("TẠP HOÁ CÔ SÁU", "#c93a2a"), roughness: 0.55,
      emissive: "#ffffff", emissiveMap: signTexture("TẠP HOÁ CÔ SÁU", "#c93a2a"),
      emissiveIntensity: night ? 0.95 : 0.15,
    }),
  );
  sign.position.set(0, 2.82, 0.1);
  g.add(sign);
  const sub = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 0.34, 0.1),
    new THREE.MeshStandardMaterial({
      map: signTexture("ĐỒ ĂN · NƯỚC UỐNG · ĐỒ DÙNG", "#1d7a4a"), roughness: 0.6,
      emissive: "#ffffff", emissiveMap: signTexture("ĐỒ ĂN · NƯỚC UỐNG · ĐỒ DÙNG", "#1d7a4a"),
      emissiveIntensity: night ? 0.7 : 0.12,
    }),
  );
  sub.position.set(0, 2.28, 0.08);
  g.add(sub);
  // mái hiên sọc
  const awning = box(6.4, 0.06, 1.15, mat("#1d7a4a", 0.9), 0, 2.12, 0.55);
  awning.rotation.x = 0.3;
  g.add(awning);
  // mặt tiền mở: kệ hàng đầy màu sắc nhìn thấy từ quán
  g.add(box(6.0, 1.95, 0.12, mat("#2c2118", 0.95), 0, 1.02, -0.55));
  const productColors = ["#ff5a4a", "#ffb340", "#3ecf6e", "#3ea6ff", "#ff7ac0", "#ffd93c", "#2ee6c8", "#f2ead8"];
  for (let shelf = 0; shelf < 3; shelf++) {
    const y = 0.45 + shelf * 0.55;
    g.add(box(5.7, 0.05, 0.34, mat("#8a6a44", 0.8), 0, y, -0.32));
    for (let i = 0; i < 16; i++) {
      const h = 0.24 + ((i * 7 + shelf * 3) % 4) * 0.05;
      g.add(box(0.24, h, 0.2, mat(productColors[(i + shelf * 3) % productColors.length] ?? "#ffb340", 0.6),
        -2.65 + i * 0.355, y + h / 2 + 0.03, -0.32, 0.015));
    }
  }
  // tủ lạnh nước ngọt + quầy + két hàng trước cửa
  const fridge = box(0.95, 1.75, 0.6, mat("#dfe8ee", 0.35, 0.3), -2.75, 0.88, 0.45, 0.03);
  g.add(fridge);
  g.add(box(0.78, 1.45, 0.05, new THREE.MeshStandardMaterial({
    color: "#9fd4e8", emissive: "#bfe8ff", emissiveIntensity: night ? 0.9 : 0.3, roughness: 0.2,
  }), -2.75, 0.92, 0.77));
  for (let i = 0; i < 4; i++) {
    g.add(cyl(0.055, 0.055, 0.24, mat(productColors[i * 2] ?? "#ff5a4a", 0.4), -3.0 + i * 0.17, 1.15, 0.82, 8));
    g.add(cyl(0.055, 0.055, 0.24, mat(productColors[i * 2 + 1] ?? "#3ecf6e", 0.4), -3.0 + i * 0.17, 0.72, 0.82, 8));
  }
  g.add(box(2.2, 0.85, 0.65, mat("#7a5a3a", 0.8), 1.9, 0.43, 0.5, 0.02)); // quầy
  g.add(box(2.3, 0.06, 0.72, mat("#a8825c", 0.7), 1.9, 0.89, 0.5));
  for (const [x, c] of [[-1.5, "#c93a2a"], [-0.8, "#1d7a4a"], [3.0, "#2456c8"]] as const) {
    g.add(box(0.62, 0.36, 0.46, mat(c, 0.55), x, 0.18, 0.85, 0.02));
    for (let b = 0; b < 4; b++) {
      g.add(cyl(0.04, 0.04, 0.26, mat("#5a3d1e", 0.3), x - 0.18 + (b % 2) * 0.36, 0.49, 0.75 + Math.floor(b / 2) * 0.2, 8));
    }
  }
  // đèn lồng + dây đèn trước hiên
  for (const x of [-2.8, -1.4, 0, 1.4, 2.8]) {
    const lantern = ball(0.14, new THREE.MeshStandardMaterial({
      color: "#8a2a1a", emissive: "#ff7a3c", emissiveIntensity: night ? 1.6 : 0.25, roughness: 0.7,
    }), x, 1.92, 0.95, 0.85);
    g.add(lantern);
  }
  const glow = new THREE.PointLight("#e0a05e", night ? 20 : 5, 11, 1.9);
  glow.position.set(0, 2.0, 1.6);
  g.add(glow);
  return g;
}

/** Loa kẹo kéo karaoke: woofer/tweeter, vòng LED, EQ, tay kéo, bánh xe, sóng âm, nốt nhạc. */
function buildKaraokeSpeaker(refs: SceneRefs): THREE.Group {
  const g = new THREE.Group();
  const bodyM = mat("#23262e", 0.45, 0.25);
  g.add(box(0.62, 0.95, 0.5, bodyM, 0, 0.58, 0, 0.06));
  g.add(box(0.66, 0.08, 0.54, mat("#c93a2a", 0.5), 0, 1.09, 0, 0.03));
  // woofer lớn + vòng LED đổi màu
  const woofer = cyl(0.21, 0.23, 0.07, mat("#14161c", 0.6), 0, 0.42, 0.26, 28);
  woofer.rotation.x = Math.PI / 2;
  g.add(woofer);
  const cone = cyl(0.07, 0.16, 0.09, mat("#3d434d", 0.5, 0.4), 0, 0.42, 0.29, 24);
  cone.rotation.x = Math.PI / 2;
  g.add(cone);
  const ledMat = new THREE.MeshStandardMaterial({
    color: "#123", emissive: "#2ee6c8", emissiveIntensity: 0.25, roughness: 0.4,
  });
  refs.karaokeLedMats.push(ledMat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.018, 10, 40), ledMat);
  ring.position.set(0, 0.42, 0.3);
  g.add(ring);
  // tweeter + đèn EQ
  const tweeter = cyl(0.075, 0.085, 0.06, mat("#14161c", 0.6), -0.16, 0.86, 0.26, 20);
  tweeter.rotation.x = Math.PI / 2;
  g.add(tweeter);
  for (let i = 0; i < 5; i++) {
    const eqMat = new THREE.MeshStandardMaterial({
      color: "#123", emissive: ["#3ecf6e", "#3ecf6e", "#ffd93c", "#ff8a3c", "#ff5a4a"][i] ?? "#3ecf6e",
      emissiveIntensity: 0.3, roughness: 0.4,
    });
    refs.karaokeLedMats.push(eqMat);
    g.add(box(0.035, 0.05 + i * 0.028, 0.02, eqMat, 0.06 + i * 0.055, 0.8 + i * 0.014, 0.265));
  }
  // núm chỉnh + màn hình nhỏ + đèn bluetooth
  for (let i = 0; i < 3; i++) {
    const knob = cyl(0.032, 0.032, 0.035, mat("#c9cdd4", 0.35, 0.7), -0.18 + i * 0.11, 1.0, 0.26, 14);
    knob.rotation.x = Math.PI / 2;
    g.add(knob);
  }
  const btMat = new THREE.MeshStandardMaterial({ color: "#123", emissive: "#3ea6ff", emissiveIntensity: 0.4 });
  refs.karaokeLedMats.push(btMat);
  g.add(ball(0.02, btMat, 0.24, 1.0, 0.26));
  // tay kéo + bánh xe
  for (const s of [-1, 1]) {
    const wheel = cyl(0.11, 0.11, 0.06, mat("#14161c", 0.7), s * 0.26, 0.11, -0.12, 18);
    wheel.rotation.z = Math.PI / 2;
    g.add(wheel);
    g.add(cyl(0.02, 0.02, 0.55, mat("#8a9099", 0.35, 0.8), s * 0.2, 1.32, -0.18, 8));
  }
  const handle = cyl(0.025, 0.025, 0.44, mat("#2a2420", 0.6), 0, 1.6, -0.18, 10);
  handle.rotation.z = Math.PI / 2;
  g.add(handle);
  // sóng âm phát ra phía trước (hiện khi hát)
  for (let i = 0; i < 3; i++) {
    const wave = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.014, 8, 36, Math.PI * 0.9),
      new THREE.MeshBasicMaterial({ color: "#7ae8ff", transparent: true, opacity: 0 }),
    );
    wave.position.set(0, 0.55, 0.45);
    wave.rotation.z = Math.PI * 0.05;
    wave.userData.phase = i / 3;
    g.add(wave);
    refs.karaokeWaves.push(wave);
  }
  // nốt nhạc bay lên
  const noteTex = canvasTexture(96, 96, (ctx2) => {
    ctx2.font = "900 72px sans-serif";
    ctx2.textAlign = "center"; ctx2.textBaseline = "middle";
    ctx2.fillStyle = "#ffd93c";
    ctx2.fillText("♪", 48, 50);
  });
  for (let i = 0; i < 6; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: noteTex, transparent: true, depthWrite: false, opacity: 0,
    }));
    sprite.userData.phase = i / 6;
    sprite.scale.set(0.32, 0.32, 1);
    g.add(sprite);
    refs.karaokeNotes.push(sprite);
  }
  return g;
}

/** Phòng VIP riêng (đặt tách khỏi sân quán ở x=-42): 10 bối cảnh khác nhau thật
 * về hình khối/trang trí/ánh sáng/khung cảnh, sofa, bàn, TV karaoke, loa + mic,
 * phông chụp ảnh, cửa/rèm riêng tư, lối đi cho nhân viên phục vụ riêng. */
export const VIP_ROOM_POS: [number, number] = [-42, 0];
export type VipLightMode = "warm" | "neon" | "party";
interface VipThemeVisual {
  carpet: string; wall: string; wallSide: string; sofa: string; cushion: string;
  accent: string; light: string; backdropBg: string; backdropFg: string;
}
const VIP_THEME_VISUALS: Record<string, VipThemeVisual> = {
  skyline: { carpet: "#1e2a44", wall: "#16233d", wallSide: "#1d2f52", sofa: "#2a4a7a", cushion: "#3a629c", accent: "#f0a63c", light: "#ffd9a0", backdropBg: "#0d1b3e", backdropFg: "#ffd93c" },
  neon: { carpet: "#2a0f38", wall: "#1d0a2e", wallSide: "#2e1445", sofa: "#5a1e6e", cushion: "#7d2a94", accent: "#ff7ac0", light: "#ff9ad5", backdropBg: "#2a0a3e", backdropFg: "#2ee6c8" },
  tropical: { carpet: "#2e4a33", wall: "#1e3d2a", wallSide: "#2a5238", sofa: "#8a6a44", cushion: "#a8875a", accent: "#3ecf6e", light: "#d8f2c8", backdropBg: "#0b3d2e", backdropFg: "#a8e063" },
  beach: { carpet: "#d9b878", wall: "#7a4a5a", wallSide: "#8a5a44", sofa: "#e8dcc4", cushion: "#f2e8d8", accent: "#ff8a3c", light: "#ffb45e", backdropBg: "#e0632a", backdropFg: "#fff2c8" },
  classic: { carpet: "#4a2e1e", wall: "#3a2618", wallSide: "#4a3220", sofa: "#6e3a26", cushion: "#8a4f33", accent: "#d4af37", light: "#ffd9a0", backdropBg: "#2a1a10", backdropFg: "#d4af37" },
  executive: { carpet: "#17171d", wall: "#101016", wallSide: "#1c1c24", sofa: "#23232e", cushion: "#30303e", accent: "#d4af37", light: "#fff2d8", backdropBg: "#0a0a0f", backdropFg: "#d4af37" },
  birthday: { carpet: "#f2d8e8", wall: "#7a4a6e", wallSide: "#8a5a7e", sofa: "#e89bc0", cushion: "#f2c8d8", accent: "#ff7ac0", light: "#ffd8ec", backdropBg: "#e89bc0", backdropFg: "#5a2a4a" },
  hoian: { carpet: "#6e4a26", wall: "#c9932a", wallSide: "#b8842a", sofa: "#7a3a26", cushion: "#94482e", accent: "#ff5a3c", light: "#ffd9a0", backdropBg: "#8a5a10", backdropFg: "#ffe8b0" },
  mekong: { carpet: "#5a4632", wall: "#2a4a44", wallSide: "#356058", sofa: "#2e6b4f", cushion: "#3a8563", accent: "#ffd9a0", light: "#ffe8c8", backdropBg: "#123a3a", backdropFg: "#a8e8d8" },
  sen: { carpet: "#4a4468", wall: "#3d3858", wallSide: "#4c4670", sofa: "#6e6394", cushion: "#8a7ab8", accent: "#f2c8d8", light: "#f2e8ff", backdropBg: "#2e2a4a", backdropFg: "#f2c8d8" },
};
/** Phông cảnh vẽ tay theo bối cảnh (skyline/biển/sông/hồ sen...) trên tường sau. */
function vipBackdropTexture(themeId: string, label: string): THREE.CanvasTexture {
  return canvasTexture(1024, 560, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    if (themeId === "beach") { grad.addColorStop(0, "#5a2a6e"); grad.addColorStop(0.55, "#e0632a"); grad.addColorStop(1, "#ffd93c"); }
    else if (themeId === "mekong") { grad.addColorStop(0, "#f2c878"); grad.addColorStop(0.5, "#a8d8c8"); grad.addColorStop(1, "#2a8a7a"); }
    else if (themeId === "sen") { grad.addColorStop(0, "#d8d2f2"); grad.addColorStop(1, "#7a9a8a"); }
    else if (themeId === "tropical") { grad.addColorStop(0, "#a8e063"); grad.addColorStop(1, "#1d7a4a"); }
    else { grad.addColorStop(0, "#0d1b3e"); grad.addColorStop(1, "#274b8f"); }
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    if (themeId === "skyline" || themeId === "executive") {
      for (let i = 0; i < 90; i++) { g.fillStyle = "rgba(255,255,255,0.85)"; g.fillRect(Math.random() * w, Math.random() * h * 0.4, 2.5, 2.5); }
      for (let x = 0; x < w; x += 46) {
        const bh = 130 + ((x * 37) % 240);
        g.fillStyle = "#0a1428"; g.fillRect(x, h - bh, 40, bh);
        g.fillStyle = "#ffd93c";
        for (let wy = h - bh + 14; wy < h - 16; wy += 26) for (let wx = x + 7; wx < x + 34; wx += 13) {
          if ((wx * wy) % 3 !== 0) g.fillRect(wx, wy, 6, 9);
        }
      }
      g.fillStyle = "#ffd93c"; g.beginPath(); g.arc(w * 0.82, h * 0.18, 34, 0, 7); g.fill();
    } else if (themeId === "beach") {
      g.fillStyle = "#fff2c8"; g.beginPath(); g.arc(w / 2, h * 0.58, 74, 0, 7); g.fill();
      g.fillStyle = "#2a6b8a"; g.fillRect(0, h * 0.66, w, h * 0.2);
      g.fillStyle = "rgba(255,242,200,0.8)";
      for (let i = 0; i < 26; i++) g.fillRect(w / 2 - 90 + Math.random() * 180, h * 0.68 + Math.random() * h * 0.16, 26, 3);
      g.fillStyle = "#f2dfae"; g.fillRect(0, h * 0.86, w, h * 0.14);
    } else if (themeId === "mekong") {
      g.fillStyle = "#fff2c8"; g.beginPath(); g.arc(w * 0.2, h * 0.2, 44, 0, 7); g.fill();
      g.fillStyle = "#1d5a4a";
      for (let x = -20; x < w; x += 90) { g.beginPath(); g.ellipse(x + 40, h * 0.52, 70, 42, 0, 0, 7); g.fill(); }
      g.fillStyle = "#2a8a9a"; g.fillRect(0, h * 0.6, w, h * 0.4);
      g.fillStyle = "#4a3220";
      g.beginPath(); g.moveTo(w * 0.38, h * 0.8); g.lineTo(w * 0.66, h * 0.8); g.lineTo(w * 0.6, h * 0.88); g.lineTo(w * 0.44, h * 0.88); g.closePath(); g.fill();
      g.fillRect(w * 0.5, h * 0.66, 8, h * 0.14);
      g.fillStyle = "#f2ead8"; g.beginPath(); g.moveTo(w * 0.51, h * 0.66); g.lineTo(w * 0.51, h * 0.8); g.lineTo(w * 0.62, h * 0.8); g.closePath(); g.fill();
    } else if (themeId === "sen") {
      g.fillStyle = "#5a8a7a"; g.fillRect(0, h * 0.55, w, h * 0.45);
      for (let i = 0; i < 34; i++) {
        const x = Math.random() * w; const y = h * 0.58 + Math.random() * h * 0.38;
        g.fillStyle = "#2e6b4f"; g.beginPath(); g.ellipse(x, y, 42, 13, 0, 0, 7); g.fill();
        if (i % 3 === 0) { g.fillStyle = "#f2a8c8"; g.beginPath(); g.ellipse(x, y - 12, 13, 19, 0, 0, 7); g.fill(); }
      }
      g.fillStyle = "rgba(90,74,106,0.75)";
      g.beginPath(); g.moveTo(0, h * 0.55); g.lineTo(w * 0.3, h * 0.24); g.lineTo(w * 0.55, h * 0.55); g.closePath(); g.fill();
    } else if (themeId === "tropical") {
      for (let i = 0; i < 46; i++) {
        const x = Math.random() * w; const y = Math.random() * h;
        g.fillStyle = i % 2 ? "rgba(20,90,50,0.8)" : "rgba(46,160,90,0.75)";
        g.beginPath(); g.ellipse(x, y, 66, 20, (i % 7) * 0.45, 0, 7); g.fill();
      }
    }
    g.fillStyle = "rgba(10,8,6,0.55)"; g.fillRect(0, h - 74, w, 74);
    g.fillStyle = "#ffe8b0";
    g.font = "900 44px 'Be Vietnam Pro', sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(label.toUpperCase(), w / 2, h - 36);
  });
}
function buildVipRoom(
  tierName: string, night: boolean, themeId = "skyline", themeName = "", lightMode: VipLightMode = "warm",
): THREE.Group {
  const v = VIP_THEME_VISUALS[themeId] ?? VIP_THEME_VISUALS.skyline!;
  const g = new THREE.Group();
  g.position.set(VIP_ROOM_POS[0], 0, VIP_ROOM_POS[1]);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(11, 8.5), mat(v.carpet, 1));
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.y = 0.01;
  carpet.receiveShadow = true;
  g.add(carpet);
  // lối đi phục vụ riêng (thảm chạy từ cửa tới sofa)
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.1), mat(v.accent, 0.95));
  runner.rotation.x = -Math.PI / 2;
  runner.rotation.z = 0.32;
  runner.position.set(1.9, 0.025, -1.15);
  g.add(runner);
  // tường + phông cảnh bối cảnh (cửa sổ/phông chụp ảnh)
  g.add(box(11, 3.6, 0.25, mat(v.wall, 0.9), 0, 1.8, -4.1));
  g.add(box(0.25, 3.6, 8.5, mat(v.wallSide, 0.9), -5.4, 1.8, 0));
  g.add(box(0.25, 3.6, 8.5, mat(v.wallSide, 0.9), 5.4, 1.8, 0));
  const backdropTex = vipBackdropTexture(themeId, themeName || tierName);
  const backdrop = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 2.6, 0.1),
    new THREE.MeshStandardMaterial({
      map: backdropTex, roughness: 0.55, emissive: "#ffffff", emissiveMap: backdropTex,
      emissiveIntensity: night ? 0.75 : 0.45,
    }),
  );
  backdrop.position.set(-2.85, 1.7, -3.92);
  g.add(backdrop);
  g.add(box(5.0, 2.8, 0.05, mat(v.accent, 0.45, 0.5), -2.85, 1.7, -3.99));
  for (let i = 0; i < 9; i++) {
    const bulb = ball(0.045, new THREE.MeshStandardMaterial({
      color: "#6b5a2e", emissive: v.accent, emissiveIntensity: 2.0, roughness: 0.4,
    }), -5.05 + i * 0.55, 3.18, -3.88);
    g.add(bulb);
  }
  // TV karaoke lớn + loa/mic riêng trong phòng
  const tv = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 1.9, 0.1),
    new THREE.MeshStandardMaterial({
      map: signTexture("♪ KARAOKE VIP ♪", "#101828", "#7ae8ff"), roughness: 0.35,
      emissive: "#ffffff", emissiveMap: signTexture("♪ KARAOKE VIP ♪", "#101828", "#7ae8ff"),
      emissiveIntensity: 0.9,
    }),
  );
  tv.position.set(2.6, 2.0, -3.92);
  g.add(tv);
  g.add(box(3.6, 2.1, 0.06, mat("#14161c", 0.5), 2.6, 2.0, -3.99));
  for (const sx of [0.62, 4.58]) {
    const spk = box(0.34, 1.05, 0.34, mat("#1c1c22", 0.55), sx, 0.55, -3.55, 0.03);
    g.add(spk);
    const woofer = cyl(0.13, 0.13, 0.04, mat(v.accent, 0.4, 0.4), sx, 0.78, -3.36, 18);
    woofer.rotation.x = Math.PI / 2;
    g.add(woofer);
    const cone = cyl(0.09, 0.13, 0.05, mat("#33333e", 0.6), sx, 0.42, -3.36, 18);
    cone.rotation.x = Math.PI / 2;
    g.add(cone);
  }
  // giá mic đứng cạnh sofa
  g.add(cyl(0.16, 0.2, 0.04, mat("#23262e", 0.5, 0.5), 1.85, 0.02, -1.05, 16));
  g.add(cyl(0.018, 0.018, 1.25, mat("#8a9099", 0.35, 0.8), 1.85, 0.65, -1.05, 8));
  const standMic = cyl(0.024, 0.03, 0.22, mat("#23262e", 0.45, 0.4), 1.85, 1.34, -1.05, 10);
  standMic.rotation.z = 0.35;
  g.add(standMic);
  g.add(ball(0.05, mat("#c9cdd4", 0.35, 0.7), 1.81, 1.47, -1.05));
  // sofa chữ L + bàn kính/đá + ghế
  const sofaM = mat(v.sofa, 0.85);
  g.add(box(4.6, 0.55, 1.05, sofaM, -0.6, 0.42, -1.5, 0.09));
  g.add(box(4.6, 0.85, 0.28, sofaM, -0.6, 0.85, -1.95, 0.09));
  for (const x of [-2.2, -0.6, 1.0]) g.add(box(1.35, 0.18, 0.85, mat(v.cushion, 0.85), x, 0.72, -1.45, 0.07));
  for (const x of [-2.5, 1.3]) g.add(box(0.5, 0.42, 0.16, mat(v.accent, 0.8), x, 0.92, -1.82, 0.06));
  g.add(box(1.05, 0.55, 2.6, sofaM, -3.35, 0.42, -0.1, 0.09));
  g.add(box(0.28, 0.85, 2.6, sofaM, -3.8, 0.85, -0.1, 0.09));
  const tableTop = cyl(0.95, 0.95, 0.06,
    themeId === "executive" ? mat("#17171d", 0.18, 0.5) : mat("#2c3a44", 0.2, 0.4),
    -0.6, 0.52, -0.15, 28);
  g.add(tableTop);
  g.add(cyl(0.09, 0.14, 0.5, mat(v.accent, 0.35, 0.8), -0.6, 0.26, -0.15, 14));
  // rèm riêng tư cạnh TV + tường trước có cửa thật (mở khi khách vào phòng)
  const curtain = box(1.1, 2.7, 0.08, mat(v.sofa, 0.95), 4.85, 1.4, -3.9);
  curtain.rotation.y = 0.12;
  g.add(curtain);
  // tường trước (z=4.1): hai đoạn tường + lanh tô, chừa ô cửa x 3.05..4.15
  g.add(box(8.45, 3.6, 0.25, mat(v.wallSide, 0.9), -1.18, 1.8, 4.1));
  g.add(box(1.25, 3.6, 0.25, mat(v.wallSide, 0.9), 4.78, 1.8, 4.1));
  g.add(box(1.1, 1.1, 0.25, mat(v.wallSide, 0.9), 3.6, 3.05, 4.1));
  // khung cửa + biển phòng trên cửa (mặt trong)
  g.add(box(0.09, 2.55, 0.3, mat(v.accent, 0.45, 0.5), 3.02, 1.27, 4.1));
  g.add(box(0.09, 2.55, 0.3, mat(v.accent, 0.45, 0.5), 4.18, 1.27, 4.1));
  const doorSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.34, 0.06),
    new THREE.MeshStandardMaterial({
      map: signTexture("★ PHÒNG VIP ★", "#1c1408", "#ffd93c"),
      emissive: "#ffffff",
      emissiveMap: signTexture("★ PHÒNG VIP ★", "#1c1408", "#ffd93c"),
      emissiveIntensity: 0.85, roughness: 0.5,
    }),
  );
  doorSign.position.set(3.6, 2.78, 3.94);
  doorSign.rotation.y = Math.PI;
  g.add(doorSign);
  // cánh cửa gỗ bản lề trái, animate mở vào trong khi vào phòng
  const doorPivot = new THREE.Group();
  doorPivot.name = "vipDoor";
  doorPivot.position.set(3.06, 0, 4.1);
  const doorPanel = box(1.06, 2.48, 0.07, mat("#4a3220", 0.75), 0.53, 1.24, 0, 0.02);
  doorPivot.add(doorPanel);
  doorPivot.add(box(0.8, 0.9, 0.03, mat(v.accent, 0.5, 0.4), 0.53, 1.75, -0.05));
  doorPivot.add(box(0.8, 0.7, 0.03, mat("#5a3d26", 0.8), 0.53, 0.62, -0.05));
  doorPivot.add(ball(0.05, mat("#d4af37", 0.3, 0.85), 0.94, 1.22, -0.09));
  doorPivot.rotation.y = 0;
  g.add(doorPivot);
  // thảm chùi chân + đèn tường hai bên cửa
  g.add(box(1.3, 0.03, 0.7, mat("#3a2c1e", 0.95), 3.6, 0.02, 3.55));
  for (const sx of [2.75, 4.45]) {
    g.add(ball(0.07, new THREE.MeshStandardMaterial({
      color: "#6b5a2e", emissive: v.light, emissiveIntensity: 1.9, roughness: 0.4,
    }), sx, 2.35, 3.92));
  }
  // trần phòng: sân thượng/vườn/biển/sông = giàn pergola thoáng; còn lại trần kín + dầm
  const openAir = ["skyline", "tropical", "beach", "mekong"].includes(themeId);
  if (!openAir) {
    g.add(box(11, 0.18, 8.5, mat(v.wall, 0.95), 0, 3.68, 0));
  }
  for (let i = 0; i < 6; i++) {
    g.add(box(11, 0.14, 0.22, mat(openAir ? "#5a4632" : v.accent, 0.8), 0, 3.55, -3.6 + i * 1.45));
  }
  for (const [lx, lz] of [[-3.6, -2.6], [2.6, -2.6], [-3.6, 2.4], [2.6, 2.4]] as const) {
    g.add(cyl(0.16, 0.2, 0.06, new THREE.MeshStandardMaterial({
      color: "#6b5a2e", emissive: v.light, emissiveIntensity: 1.6, roughness: 0.5,
    }), lx, 3.46, lz, 14));
  }
  // chân tường + ốp tường + thảm tròn dưới sofa/bàn
  g.add(box(11, 0.18, 0.06, mat(v.accent, 0.6, 0.3), 0, 0.09, -3.95));
  g.add(box(0.06, 0.18, 8.5, mat(v.accent, 0.6, 0.3), -5.25, 0.09, 0));
  g.add(box(0.06, 0.18, 8.5, mat(v.accent, 0.6, 0.3), 5.25, 0.09, 0));
  const rug = cyl(2.35, 2.35, 0.025, mat(v.sofa, 0.98), -0.6, 0.02, -0.55, 36);
  rug.scale.z = 0.72;
  g.add(rug);
  // khung cửa sổ chia ô trên phông cảnh
  for (let i = 0; i < 4; i++) {
    g.add(box(0.06, 2.6, 0.05, mat("#2a2420", 0.6), -4.65 + i * 1.2, 1.7, -3.85));
  }
  g.add(box(4.8, 0.06, 0.05, mat("#2a2420", 0.6), -2.85, 1.7, -3.85));
  // tranh treo tường hai bên + góc chụp ảnh (khung neon + đèn vòng) ở tường trái
  for (const [ax, az, ry] of [[-5.24, 1.2, Math.PI / 2], [5.24, -1.4, -Math.PI / 2]] as const) {
    const art = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.85, 0.05),
      new THREE.MeshStandardMaterial({
        map: vipBackdropTexture(themeId, themeName || tierName), roughness: 0.6,
        emissive: "#ffffff", emissiveMap: vipBackdropTexture(themeId, themeName || tierName),
        emissiveIntensity: 0.35,
      }),
    );
    art.position.set(ax, 2.0, az);
    art.rotation.y = ry;
    g.add(art);
  }
  const photoFrame = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.045, 10, 40),
    new THREE.MeshStandardMaterial({ color: v.accent, emissive: v.accent, emissiveIntensity: 1.5, roughness: 0.4 }),
  );
  photoFrame.position.set(-4.75, 1.65, 2.75);
  photoFrame.rotation.y = 0.7;
  g.add(photoFrame);
  g.add(cyl(0.025, 0.025, 1.05, mat("#23262e", 0.5, 0.6), -4.75, 0.52, 2.75, 8));
  const photoSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.3, 0.05),
    new THREE.MeshStandardMaterial({
      map: signTexture("GÓC CHỤP ẢNH VIP", "#1c1408", "#ff9ad5"), emissive: "#ffffff",
      emissiveMap: signTexture("GÓC CHỤP ẢNH VIP", "#1c1408", "#ff9ad5"),
      emissiveIntensity: 0.8, roughness: 0.5,
    }),
  );
  photoSign.position.set(-5.22, 2.85, 2.75);
  photoSign.rotation.y = Math.PI / 2;
  g.add(photoSign);
  // minibar dọc tường phải: tủ, chai, ly, xô đá, đĩa trái cây
  g.add(box(0.62, 0.95, 2.5, mat("#2a2018", 0.7), 4.95, 0.48, 0.9, 0.03));
  g.add(box(0.7, 0.06, 2.6, mat(v.accent, 0.4, 0.5), 4.95, 0.99, 0.9));
  const bottleCols = ["#1d7a4a", "#7d1f3a", "#d9a03c", "#1d5a8a", "#5a3d8a", "#c93a2a"];
  bottleCols.forEach((c, i) => {
    const bz = -0.05 + i * 0.36;
    g.add(cyl(0.055, 0.06, 0.34, mat(c, 0.25, 0.2), 5.05, 1.19, bz, 10));
    g.add(cyl(0.018, 0.03, 0.12, mat(c, 0.25, 0.2), 5.05, 1.42, bz, 8));
  });
  for (let i = 0; i < 4; i++) {
    g.add(cyl(0.045, 0.035, 0.11, new THREE.MeshStandardMaterial({
      color: "#cfe8f2", transparent: true, opacity: 0.55, roughness: 0.12,
    }), 4.78, 1.08, 0.15 + i * 0.3, 10));
  }
  const iceBucket = cyl(0.17, 0.13, 0.26, mat("#c9cdd4", 0.25, 0.85), 4.9, 1.15, 1.95, 16);
  g.add(iceBucket);
  g.add(cyl(0.05, 0.055, 0.32, mat("#1d7a4a", 0.25, 0.2), 4.86, 1.38, 1.92, 10));
  g.add(cyl(0.05, 0.055, 0.32, mat("#d9a03c", 0.25, 0.2), 4.98, 1.38, 2.0, 10));
  g.add(cyl(0.24, 0.16, 0.09, mat("#e9e2d2", 0.4), 4.9, 1.06, -0.45, 16));
  for (let i = 0; i < 5; i++) {
    g.add(ball(0.06, mat(bottleCols[i] ?? "#d9a03c", 0.55), 4.82 + (i % 3) * 0.09, 1.14, -0.5 + Math.floor(i / 3) * 0.1));
  }
  // đồ sẵn trên bàn VIP: chai, ly, xô đá nhỏ, hoa, chuông gọi phục vụ
  g.add(cyl(0.16, 0.12, 0.22, mat("#c9cdd4", 0.25, 0.85), -1.25, 0.66, -0.35, 16));
  g.add(cyl(0.045, 0.05, 0.3, mat("#1d7a4a", 0.25, 0.2), -1.28, 0.88, -0.38, 10));
  g.add(cyl(0.045, 0.05, 0.3, mat("#d9a03c", 0.25, 0.2), -1.18, 0.88, -0.3, 10));
  for (const [gx, gz] of [[-0.15, -0.55], [0.05, -0.1], [-0.75, 0.25], [-1.05, -0.75]] as const) {
    g.add(cyl(0.04, 0.032, 0.1, new THREE.MeshStandardMaterial({
      color: "#f2d8a0", transparent: true, opacity: 0.75, roughness: 0.15,
    }), gx, 0.6, gz, 10));
  }
  g.add(cyl(0.05, 0.07, 0.18, mat(v.accent, 0.4, 0.5), -0.35, 0.64, -0.45, 10));
  for (let i = 0; i < 5; i++) {
    g.add(ball(0.045, mat(i % 2 ? "#ff9ad5" : "#fff2e8", 0.6),
      -0.35 + Math.cos(i * 1.26) * 0.07, 0.78, -0.45 + Math.sin(i * 1.26) * 0.07));
  }
  g.add(ball(0.055, mat("#d4af37", 0.25, 0.9), 0.18, 0.58, -0.42, 0.75));
  // hai ghế bành phía trước bàn + cây xanh góc phòng mọi bối cảnh
  for (const ax of [-2.3, 1.15]) {
    g.add(box(0.78, 0.42, 0.72, mat(v.sofa, 0.85), ax, 0.36, 1.35, 0.08));
    g.add(box(0.78, 0.75, 0.2, mat(v.sofa, 0.85), ax, 0.72, 1.68, 0.08));
    g.add(box(0.55, 0.14, 0.5, mat(v.cushion, 0.85), ax, 0.6, 1.32, 0.06));
  }
  // đèn trần + ánh sáng theo chế độ khách chọn
  const chandelier = ball(0.34, new THREE.MeshStandardMaterial({
    color: "#6b5a2e", emissive: lightMode === "neon" ? "#ff7ac0" : v.light, emissiveIntensity: 1.7, roughness: 0.4,
  }), -0.6, 3.05, -0.4, 0.7);
  g.add(chandelier);
  const warm = new THREE.PointLight(
    lightMode === "neon" ? "#ff7ac0" : lightMode === "party" ? "#ffd93c" : v.light,
    lightMode === "party" ? 38 : 30, 13, 1.8);
  warm.position.set(-0.6, 2.8, -0.2);
  g.add(warm);
  const cool = new THREE.PointLight(lightMode === "neon" ? "#5fae9d" : "#8fb4c4", night ? 5 : 3, 9, 1.9);
  cool.position.set(2.6, 2.0, -2.6);
  g.add(cool);
  if (lightMode === "party") {
    const party = new THREE.PointLight("#c4838f", 8, 10, 1.9);
    party.position.set(-3.4, 2.6, 1.6);
    g.add(party);
  }

  /* ---- trang trí riêng từng bối cảnh (hình khối khác nhau, không chỉ đổi màu) ---- */
  const plantAt = (x: number, z: number, s = 1.1) => {
    const plant = buildPlant(s);
    plant.position.set(x, 0, z);
    g.add(plant);
  };
  if (themeId === "skyline") {
    // lan can sân thượng + chậu cây + kính
    for (let i = 0; i < 8; i++) g.add(cyl(0.025, 0.025, 0.95, mat("#8a9099", 0.4, 0.7), -4.9 + i * 0.62, 0.48, 2.9, 8));
    const rail = cyl(0.03, 0.03, 4.6, mat("#c9cdd4", 0.35, 0.8), -2.75, 0.97, 2.9, 8);
    rail.rotation.z = Math.PI / 2;
    g.add(rail);
    plantAt(4.7, 1.8, 1.2); plantAt(-4.9, 1.9, 1.0);
    g.add(box(1.5, 1.1, 0.05, new THREE.MeshStandardMaterial({ color: "#9ad8f2", transparent: true, opacity: 0.35, roughness: 0.1 }), 4.9, 2.1, -2.2));
  } else if (themeId === "neon") {
    // ống neon tường + cầu disco + ô sàn LED
    const neonCols = ["#ff7ac0", "#2ee6c8", "#ffd93c", "#7a5aff"];
    neonCols.forEach((c, i) => {
      const tube = cyl(0.03, 0.03, 3.4 - i * 0.4, new THREE.MeshStandardMaterial({
        color: c, emissive: c, emissiveIntensity: 2.4, roughness: 0.4,
      }), -5.2, 1.0 + i * 0.62, -1.4, 8);
      tube.rotation.x = Math.PI / 2;
      g.add(tube);
    });
    const disco = ball(0.34, mat("#c9cdd4", 0.15, 0.9), -0.6, 2.62, 1.3);
    g.add(disco);
    g.add(cyl(0.012, 0.012, 0.5, mat("#8a9099", 0.4, 0.7), -0.6, 3.15, 1.3, 6));
    for (let i = 0; i < 12; i++) {
      const tile = box(0.62, 0.03, 0.62, new THREE.MeshStandardMaterial({
        color: neonCols[i % 4], emissive: neonCols[i % 4], emissiveIntensity: 0.9, roughness: 0.5,
      }), -2.4 + (i % 4) * 0.72, 0.03, 1.6 + Math.floor(i / 4) * 0.72);
      g.add(tile);
    }
  } else if (themeId === "tropical") {
    plantAt(4.7, -1.6, 1.5); plantAt(-4.9, 1.8, 1.35); plantAt(4.8, 2.2, 1.15); plantAt(-4.8, -3.2, 1.2);
    for (let i = 0; i < 7; i++) g.add(cyl(0.045, 0.045, 3.1, mat("#a8875a", 0.85), 5.15, 1.55, -2.6 + i * 0.75, 8));
    for (let i = 0; i < 5; i++) {
      const leaf = ball(0.5, mat("#2e7a44", 0.95), -4.2 + i * 1.9, 3.25, -3.4, 0.35);
      leaf.scale.x = 1.7;
      g.add(leaf);
    }
  } else if (themeId === "beach") {
    // dừa nghiêng + ván lướt sóng + ghế dài + vỏ sò
    const trunk = cyl(0.09, 0.13, 3.0, mat("#8a6a44", 0.9), 4.6, 1.5, 1.9, 9);
    trunk.rotation.z = 0.22;
    g.add(trunk);
    for (let i = 0; i < 6; i++) {
      const frond = ball(0.62, mat("#2e7a44", 0.95), 4.0 + Math.cos(i) * 0.7, 3.05, 1.9 + Math.sin(i) * 0.7, 0.28);
      frond.scale.x = 1.8;
      frond.rotation.y = i;
      g.add(frond);
    }
    const board = box(0.55, 2.1, 0.07, mat("#ff8a3c", 0.45), -5.0, 1.05, -1.8, 0.16);
    board.rotation.z = 0.16;
    g.add(board);
    g.add(box(0.55, 0.5, 0.08, mat("#2ee6c8", 0.45), -5.17, 1.5, -1.8, 0.1));
    const lounger = box(0.75, 0.16, 1.9, mat("#f2e8d8", 0.8), 3.9, 0.32, 2.6, 0.05);
    lounger.rotation.y = -0.4;
    g.add(lounger);
    for (let i = 0; i < 6; i++) g.add(ball(0.07, mat("#fff2e8", 0.6), -3.6 + i * 0.55, 0.05, 3.3, 0.55));
  } else if (themeId === "classic") {
    // ốp gỗ + kệ sách + đèn đồng đứng
    for (let i = 0; i < 6; i++) g.add(box(0.08, 3.2, 0.7, mat(i % 2 ? "#4a3220" : "#5a3d26", 0.85), -5.2, 1.6, -2.6 + i * 0.85));
    g.add(box(0.4, 2.2, 1.7, mat("#3a2618", 0.85), 5.05, 1.1, 0.9));
    const bookCols = ["#7d1f3a", "#1d5a8a", "#1d7a4a", "#b45a1e", "#5a3d8a"];
    for (let shelf = 0; shelf < 3; shelf++) for (let i = 0; i < 7; i++) {
      g.add(box(0.24, 0.42, 0.16, mat(bookCols[(shelf + i) % 5] ?? "#7d1f3a", 0.8), 4.98, 0.55 + shelf * 0.66, 0.32 + i * 0.19));
    }
    for (const [lx, lz] of [[4.6, -3.2], [-4.9, 2.6]] as const) {
      g.add(cyl(0.03, 0.05, 1.5, mat("#d4af37", 0.35, 0.8), lx, 0.75, lz, 8));
      g.add(cyl(0.16, 0.24, 0.34, new THREE.MeshStandardMaterial({
        color: "#6b5a2e", emissive: "#ffd9a0", emissiveIntensity: 1.5, roughness: 0.6,
      }), lx, 1.66, lz, 14));
    }
  } else if (themeId === "executive") {
    // tủ cúp + tranh vàng + bàn làm việc phụ
    g.add(box(0.45, 2.3, 2.0, mat("#14141a", 0.5), 5.0, 1.15, 0.8));
    for (let i = 0; i < 4; i++) {
      g.add(cyl(0.05, 0.09, 0.3, mat("#d4af37", 0.3, 0.9), 4.92, 0.65 + (i % 2) * 0.85, 0.15 + Math.floor(i / 2) * 1.1, 12));
      g.add(ball(0.09, mat("#d4af37", 0.3, 0.9), 4.92, 0.88 + (i % 2) * 0.85, 0.15 + Math.floor(i / 2) * 1.1));
    }
    g.add(box(0.06, 1.5, 2.2, mat("#d4af37", 0.4, 0.7), -5.22, 1.9, 0.6));
    g.add(box(0.05, 1.3, 2.0, mat("#23232e", 0.7), -5.18, 1.9, 0.6));
    plantAt(-4.9, 2.8, 1.1);
  } else if (themeId === "birthday") {
    // bong bóng pastel + dây cờ + bàn bánh
    const balloonCols = ["#ff9ad5", "#9ad8f2", "#fff2a8", "#b8f2c8", "#d8b8f2"];
    for (let i = 0; i < 16; i++) {
      const bx = -4.8 + (i % 8) * 1.35;
      const by = 2.75 + ((i * 29) % 40) / 100;
      const bz = i < 8 ? -3.55 : 3.5;
      g.add(ball(0.24, mat(balloonCols[i % 5] ?? "#ff9ad5", 0.35), bx, by, bz, 1.18));
      g.add(cyl(0.006, 0.006, 0.5, mat("#f2ead8", 0.8), bx, by - 0.5, bz, 5));
    }
    for (let i = 0; i < 9; i++) {
      const flag = box(0.3, 0.36, 0.02, mat(balloonCols[i % 5] ?? "#ff9ad5", 0.8), -3.6 + i * 0.9, 3.05 - Math.sin(i / 8 * Math.PI) * 0.28, 2.2);
      flag.rotation.z = 0.12;
      g.add(flag);
    }
    g.add(cyl(0.55, 0.45, 0.75, mat("#f2c8d8", 0.7), 4.4, 0.38, 1.9, 18));
    g.add(cyl(0.34, 0.34, 0.24, mat("#fff2e8", 0.6), 4.4, 0.88, 1.9, 18));
    g.add(cyl(0.24, 0.24, 0.2, mat("#ff9ad5", 0.6), 4.4, 1.1, 1.9, 18));
    for (let i = 0; i < 5; i++) {
      g.add(ball(0.035, new THREE.MeshStandardMaterial({
        color: "#6b5a2e", emissive: "#ffb45e", emissiveIntensity: 2.2, roughness: 0.4,
      }), 4.25 + (i % 3) * 0.15, 1.3, 1.82 + Math.floor(i / 3) * 0.16));
    }
  } else if (themeId === "hoian") {
    // đèn lồng treo + cửa gỗ + chậu hoa giấy
    const lanternCols = ["#ff5a3c", "#ffd93c", "#ff7ac0", "#2ee6c8", "#ff8a3c"];
    for (let i = 0; i < 14; i++) {
      const lx = -4.6 + (i % 7) * 1.5;
      const lz = i < 7 ? -3.3 : 2.9;
      const ly = 2.9 - ((i * 17) % 35) / 100;
      const lantern = ball(0.19, new THREE.MeshStandardMaterial({
        color: lanternCols[i % 5], emissive: lanternCols[i % 5], emissiveIntensity: 1.15, roughness: 0.6,
      }), lx, ly, lz, 1.25);
      g.add(lantern);
      g.add(cyl(0.008, 0.008, 0.45, mat("#4a3220", 0.8), lx, ly + 0.42, lz, 5));
      g.add(cyl(0.02, 0.05, 0.22, mat("#d4af37", 0.6), lx, ly - 0.36, lz, 8));
    }
    for (let i = 0; i < 4; i++) g.add(box(0.07, 2.6, 0.62, mat("#5a3d26", 0.85), -5.2, 1.3, -1.6 + i * 0.78));
    plantAt(4.8, 2.4, 1.15); plantAt(-4.9, 2.9, 1.0);
  } else if (themeId === "mekong") {
    // xuồng ba lá trang trí + sàn gỗ bến + dừa nước
    const boat = new THREE.Group();
    boat.position.set(3.6, 0.18, 2.7);
    boat.rotation.y = -0.5;
    boat.add(box(2.6, 0.32, 0.72, mat("#6e4a26", 0.85), 0, 0.16, 0, 0.08));
    boat.add(box(2.2, 0.1, 0.55, mat("#8a6238", 0.85), 0, 0.36, 0));
    const bow = box(0.7, 0.26, 0.6, mat("#6e4a26", 0.85), 1.55, 0.3, 0, 0.08);
    bow.rotation.z = 0.35;
    boat.add(bow);
    boat.add(cyl(0.025, 0.025, 1.5, mat("#a8875a", 0.85), -0.4, 0.55, 0.42, 7));
    g.add(boat);
    for (let i = 0; i < 7; i++) g.add(box(1.35, 0.05, 3.4, mat(i % 2 ? "#7a5a38" : "#8a6238", 0.9), -4.6 + i * 1.42, 0.035, 3.1));
    plantAt(-4.9, -3.2, 1.3); plantAt(5.0, -3.3, 1.15);
  } else if (themeId === "sen") {
    // hồ sen nhỏ + bình phong lụa + bàn trà
    const pond = cyl(1.05, 1.15, 0.22, mat("#3d5a6e", 0.35), 4.1, 0.11, 2.2, 24);
    g.add(pond);
    const water = cyl(0.95, 0.95, 0.04, new THREE.MeshStandardMaterial({
      color: "#2a6b8a", roughness: 0.15, emissive: "#17455e", emissiveIntensity: 0.4,
    }), 4.1, 0.23, 2.2, 24);
    g.add(water);
    for (let i = 0; i < 7; i++) {
      const lx = 3.55 + (i % 3) * 0.5;
      const lz = 1.85 + Math.floor(i / 3) * 0.45;
      const leaf = cyl(0.17, 0.17, 0.025, mat("#2e7a5a", 0.8), lx, 0.27, lz, 14);
      g.add(leaf);
      if (i % 2 === 0) g.add(ball(0.07, mat("#f2a8c8", 0.6), lx + 0.08, 0.36, lz, 1.3));
    }
    for (let i = 0; i < 3; i++) {
      const screen = box(0.06, 2.1, 1.05, mat(i % 2 ? "#e8dcc8" : "#d8c8e8", 0.9), -5.05 + i * 0.32, 1.05, 1.7 + i * 0.55);
      screen.rotation.y = 0.5 - i * 0.22;
      g.add(screen);
    }
    g.add(box(1.15, 0.12, 0.7, mat("#4a3220", 0.8), -3.9, 0.42, 2.7, 0.03));
    g.add(cyl(0.11, 0.14, 0.16, mat("#7a9a8a", 0.4), -4.05, 0.56, 2.7, 14));
    g.add(cyl(0.045, 0.035, 0.06, mat("#f2ead8", 0.4), -3.72, 0.51, 2.6, 12));
    g.add(cyl(0.045, 0.035, 0.06, mat("#f2ead8", 0.4), -3.72, 0.51, 2.84, 12));
  } else {
    plantAt(4.7, -1.2, 1.15);
  }
  // kệ trang trí chung (chai chỉ để trưng bày)
  g.add(box(1.7, 1.5, 0.4, mat(v.wallSide, 0.85), 4.55, 0.78, 0.6));
  for (let i = 0; i < 5; i++) {
    g.add(cyl(0.05, 0.05, 0.34, mat(["#5a3d1e", "#2e5d33", "#7d1f3a", "#d4af37", "#31556e"][i] ?? "#5a3d1e", 0.3),
      4.0 + i * 0.28, 1.72, 0.6, 10));
  }
  return g;
}

function buildScene(
  scene: THREE.Scene,
  tables: SceneTable[],
  character: SceneCharacter,
  opts: SceneOptions,
): SceneRefs {
  const tier = opts.tierIndex;
  const refs: SceneRefs = {
    customerGroups: new Map(), tableGroups: new Map(), smoke: [],
    ember: new THREE.MeshStandardMaterial({ color: "#3a1408", emissive: "#ff5a1a", emissiveIntensity: 1.6, roughness: 0.9 }),
    fan: null, hero: null, bulbs: [],
    server: null, serverTray: null, servedGroup: null, servedKey: "", steam: [],
    npcs: new Map(), staffExtras: [], traffic: [], parkedBike: null, bikeRider: null, objectiveMarker: null,
    pedestrians: [], lightLamps: [], pedLamps: [], countdown: null,
    cityGroup: null, cityChunks: new Map(), cityFocusKey: "", signMats: [], treeTops: [],
    updateCityChunks: null, respawnVehicle: null,
    vipDoor: null,
    karaokeSpeaker: null, karaokeLedMats: [], karaokeWaves: [], karaokeNotes: [], karaokeMic: null,
    buddyPool: [],
  };

  const skyColor = opts.visual?.sky ?? "#0d1526";
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.Fog(skyColor, 85, 330);
  const skyCol = new THREE.Color(skyColor);
  const skyLum = 0.2126 * skyCol.r + 0.7152 * skyCol.g + 0.0722 * skyCol.b;
  const dayFactor = Math.max(0, Math.min(1, (skyLum - 0.08) / 0.45));
  const night = dayFactor < 0.45;

  // ---- ánh sáng: ambient + hemisphere đủ mạnh để mặt tiền nhà giữ màu ----
  scene.add(new THREE.AmbientLight("#cdd8ea", 0.5 + dayFactor * 0.55));
  scene.add(new THREE.HemisphereLight(
    night ? "#5d7aa8" : "#bcd8f2", "#6b5540", 0.95 + dayFactor * 0.75));
  const moon = new THREE.DirectionalLight(
    night ? "#a8c2ea" : "#fff2d8", 0.85 + dayFactor * 1.9);
  moon.position.set(-9, 13, 7);
  moon.castShadow = !opts.vipTier; // phòng VIP dùng đèn điểm, tắt shadow map cho nhẹ
  moon.shadow.mapSize.set(getCitySettings().quality === "high" ? 1024 : 768, getCitySettings().quality === "high" ? 1024 : 768);
  moon.shadow.camera.left = -17; moon.shadow.camera.right = 17;
  moon.shadow.camera.top = 17; moon.shadow.camera.bottom = -17;
  moon.shadow.camera.far = 55;
  moon.shadow.bias = -0.0004;
  scene.add(moon);
  const warmLights: Array<readonly [number, number, number, number]> = opts.vipTier
    ? [] : [[-3.5, 3.1, 0.6, 19], [2.5, 3.1, 0.8, 19], [5.6, 2.6, -0.6, 12]];
  for (const [x, y, z, i] of warmLights) {
    const warm = new THREE.PointLight(opts.visual?.lightColor ?? "#e0a05e", i, 13, 1.9);
    warm.position.set(x, y, z);
    scene.add(warm);
  }
  if (!opts.vipTier) {
    const interior = new THREE.PointLight("#e8c898", 9, 8, 1.8);
    interior.position.set(3.6, 2.2, -5.6);
    scene.add(interior);
  }

  // ---- mặt đất: vỉa hè quán + ngã tư góc phố + thành phố sinh theo seed ----
  const citySettings = getCitySettings();
  const region = citySettings.regionStyle === "auto"
    ? (opts.visual?.regionId ?? "nam") : citySettings.regionStyle;
  const backdropName = opts.visual?.backdrop ?? "city";
  const threeWay = ["mountain", "highland", "island", "garden"].includes(backdropName);
  const cityCtx: CityCtx = {
    seed: citySettings.seed, region, backdrop: backdropName,
    density: citySettings.density, night,
  };
  const pavementTex = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = "#5d5044"; g.fillRect(0, 0, w, h);
    const tile = w / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const tones = ["#7d6a54", "#72604c", "#857257", "#6b5946"];
      g.fillStyle = tones[(i * 4 + j * 7) % tones.length] ?? "#72604c";
      g.fillRect(i * tile + 3, j * tile + 3, tile - 6, tile - 6);
      g.fillStyle = "rgba(255,220,170,0.06)";
      g.fillRect(i * tile + 3, j * tile + 3, tile - 6, 10);
      for (let s = 0; s < 26; s++) {
        g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.1})`;
        g.beginPath();
        g.arc(i * tile + Math.random() * tile, j * tile + Math.random() * tile, 2 + Math.random() * 9, 0, 7);
        g.fill();
      }
    }
  });
  pavementTex.wrapS = pavementTex.wrapT = THREE.RepeatWrapping;
  pavementTex.repeat.set(7, 4);
  const pavement = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 10.4),
    new THREE.MeshStandardMaterial({ map: pavementTex, roughness: 0.4, metalness: 0.05 }),
  );
  pavement.rotation.x = -Math.PI / 2;
  pavement.position.set(-2, 0, -0.1);
  pavement.receiveShadow = true;
  scene.add(pavement);

  const asphaltTex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#33373f"; g.fillRect(0, 0, w, h);
    for (let s = 0; s < 900; s++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
  asphaltTex.wrapS = asphaltTex.wrapT = THREE.RepeatWrapping;
  asphaltTex.repeat.set(16, 3);
  const asphaltMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.55, metalness: 0.04 });
  const roadPlane = (w: number, d: number, x: number, z: number, rotY = 0, y = -0.13) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), asphaltMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotY;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  // nền thành phố trong bán kính 5 km + vòng ranh giới
  const cityGround = new THREE.Mesh(
    new THREE.CircleGeometry(CITY_RADIUS, 56),
    mat(region === "tay" ? "#4a5d43" : "#5d5a4e", 1),
  );
  cityGround.rotation.x = -Math.PI / 2;
  cityGround.position.y = -0.22;
  scene.add(cityGround);
  const boundary = new THREE.Mesh(
    new THREE.RingGeometry(CITY_RADIUS - 1.6, CITY_RADIUS, 72),
    new THREE.MeshBasicMaterial({ color: "#ffb340", transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
  );
  boundary.rotation.x = -Math.PI / 2;
  boundary.position.y = 0.05;
  scene.add(boundary);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const bx2 = Math.cos(a) * (CITY_RADIUS - 3);
    const bz2 = Math.sin(a) * (CITY_RADIUS - 3);
    scene.add(cyl(0.14, 0.14, 3.2, mat("#f0a63c", 0.6), bx2, 1.6, bz2, 8));
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 1.1, 0.14),
      new THREE.MeshStandardMaterial({
        map: signTexture("RANH GIỚI 5 KM", "#8a5a10"), emissive: "#ffffff",
        emissiveMap: signTexture("RANH GIỚI 5 KM", "#8a5a10"), emissiveIntensity: night ? 0.7 : 0.15,
      }),
    );
    board.position.set(bx2, 3.4, bz2);
    board.rotation.y = -a + Math.PI / 2;
    scene.add(board);
  }
  // (mặt đường/vạch kẻ vẽ theo chunk trong buildCityChunk, phủ toàn bộ 5 km)
  const dummyM = new THREE.Object3D();
  // đại lộ chéo
  {
    const a = diagonalAngle(citySettings.seed);
    const avenue = roadPlane(CITY_RADIUS * 1.7, 8.5, -60 + Math.cos(a) * 60, 60 + Math.sin(a) * 60, -a, -0.14);
    avenue.position.set(-60 + Math.cos(a) * 150, -0.14, 60 + Math.sin(a) * 150);
  }
  // kênh/sông + cầu
  if (hasRiver(region, backdropName)) {
    const waterMat = new THREE.MeshStandardMaterial({
      color: "#2a6b8a", roughness: 0.15, metalness: 0.1,
      emissive: "#17455e", emissiveIntensity: night ? 0.55 : 0.15,
    });
    for (let x = -CITY_RADIUS + 20; x < CITY_RADIUS - 20; x += 18) {
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(19, 13), waterMat);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(x + 9, -0.18, riverZAt(citySettings.seed, x + 9));
      scene.add(seg);
    }
    const bridgeX = roadX(2);
    const bridgeZ = riverZAt(citySettings.seed, bridgeX);
    const deck = box(ROAD_WIDTH + 1.6, 0.5, 20, mat("#8a9099", 0.7), bridgeX, 0.35, bridgeZ);
    scene.add(deck);
    for (const side of [-1, 1]) {
      scene.add(box(0.22, 0.9, 20, mat("#c9cdd4", 0.6), bridgeX + side * (ROAD_WIDTH / 2 + 0.6), 0.95, bridgeZ));
    }
  }
  // chunk nhà theo block (streaming quanh điểm nhìn/người chơi)
  const cityGroup = new THREE.Group();
  scene.add(cityGroup);
  refs.cityGroup = cityGroup;
  const viewBlocks = citySettings.quality === "low" ? 1 : citySettings.quality === "high" ? 3 : 2;
  let wantedChunks = new Set<string>();
  let chunkFocus: [number, number] = [0, 0];
  refs.updateCityChunks = (focusX: number, focusZ: number) => {
    const fbx = Math.floor((focusX - CROSS_ROAD_X) / ROAD_SPACING);
    const fbz = Math.floor((focusZ - MAIN_ROAD_Z) / ROAD_SPACING);
    const key = `${fbx},${fbz}`;
    if (key !== refs.cityFocusKey) {
      refs.cityFocusKey = key;
      chunkFocus = [fbx, fbz];
      wantedChunks = new Set<string>();
      for (let i = fbx - viewBlocks; i <= fbx + viewBlocks; i++) {
        for (let j = fbz - viewBlocks; j <= fbz + viewBlocks; j++) {
          wantedChunks.add(`${i},${j}`);
        }
      }
      for (const [ck, chunk] of [...refs.cityChunks]) {
        if (!wantedChunks.has(ck)) {
          cityGroup.remove(chunk);
          disposeChunk(chunk);
          refs.cityChunks.delete(ck);
        }
      }
    }
    // dựng tối đa 3 chunk/frame để không khóa giao diện khi vào cảnh/sinh lại bản đồ
    let built = 0;
    for (const ck of wantedChunks) {
      if (built >= 3) break;
      if (refs.cityChunks.has(ck)) continue;
      const [i = 0, j = 0] = ck.split(",").map(Number);
      const dist = Math.max(Math.abs(i - chunkFocus[0]), Math.abs(j - chunkFocus[1]));
      const detail = dist <= 1 ? 2 : dist <= 3 ? 1 : 0;
      const chunk = buildCityChunk(cityCtx, i, j, detail);
      refs.cityChunks.set(ck, chunk);
      cityGroup.add(chunk);
      built++;
    }
  };
  if (!opts.vipTier) refs.updateCityChunks(0, 0); // trong phòng VIP không dựng thành phố
  // skyline xa có màu + cửa sổ sáng (không silhouette đen)
  if (!opts.vipTier) {
    const rng = rngFrom(hashSeed(citySettings.seed, 31337));
    const towers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.95 }),
      90,
    );
    const col = new THREE.Color();
    const pastel = ["#c9b8a0", "#b8c4d4", "#d4c2a8", "#aebfae", "#cbb8c4", "#b4c8c0"];
    for (let i = 0; i < 90; i++) {
      const a = rng() * Math.PI * 2;
      const r = 190 + rng() * 130;
      const h = 16 + rng() * 34;
      dummyM.position.set(Math.cos(a) * r, h / 2 - 0.2, Math.sin(a) * r);
      dummyM.rotation.set(0, rng() * Math.PI, 0);
      dummyM.scale.set(9 + rng() * 10, h, 9 + rng() * 10);
      dummyM.updateMatrix();
      towers.setMatrixAt(i, dummyM.matrix);
      towers.setColorAt(i, col.set(pastel[i % pastel.length] ?? "#c9b8a0"));
    }
    scene.add(towers);
  }

  // ---- ngã tư chính ở góc quán: vạch kẻ, vỉa hè, đèn, biển tên đường ----
  const whiteMat = new THREE.MeshBasicMaterial({ color: "#f2f0e8" });
  const stripe = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), whiteMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, -0.085, z);
    scene.add(m);
  };
  // vạch qua đường (zebra) 4 phía
  for (let i = 0; i < 6; i++) {
    stripe(0.85, 0.42, 9.75, 5.9 + i * 1.12); // phía tây, qua đường ngang
    stripe(0.85, 0.42, 18.25, 5.9 + i * 1.12); // phía đông
    stripe(0.42, 0.85, 11.2 + i * 1.12, 4.45); // phía bắc, qua đường dọc
    stripe(0.42, 0.85, 11.2 + i * 1.12, 12.95); // phía nam
  }
  // vạch qua đường ngay trước quán sang tạp hoá đối diện
  for (let i = 0; i < 6; i++) stripe(1.7, 0.42, 0, 5.9 + i * 1.12);
  // vạch dừng + mũi tên làn
  stripe(0.4, 3.1, 8.9, 10.45);
  stripe(0.4, 3.1, 19.1, 6.95);
  stripe(3.1, 0.4, 12.25, 3.6);
  stripe(3.1, 0.4, 15.75, 13.9);
  for (const [x, z, rot] of [[5, 10.45, -Math.PI / 2], [23, 6.95, Math.PI / 2], [12.25, -2, 0], [15.75, 19, Math.PI]] as const) {
    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 1.25, 3),
      whiteMat,
    );
    arrow.rotation.x = -Math.PI / 2;
    arrow.rotation.z = rot;
    arrow.scale.y = 1;
    arrow.position.set(x, -0.08, z);
    scene.add(arrow);
  }
  // bó vỉa + vỉa hè góc ngã tư + nắp cống/rãnh
  const curbMat = mat("#9a9184", 0.85);
  scene.add(box(21.5, 0.16, 0.34, curbMat, -0.2, -0.06, 5.05));
  scene.add(box(0.34, 0.16, 10.4, curbMat, 10.35, -0.06, -0.1));
  scene.add(box(15, 0.16, 0.34, curbMat, 25.2, -0.06, 5.05));
  scene.add(box(30, 0.16, 0.34, curbMat, 2, -0.06, 12.35));
  scene.add(box(0.34, 0.16, 16, curbMat, 17.65, -0.06, 20.4));
  scene.add(box(0.34, 0.16, 10.4, curbMat, 17.65, -0.06, -0.1));
  for (const [x, z] of [[12.6, 7.2], [15.4, 10.4], [6, 8.7], [14, 16]] as const) {
    const manhole = cyl(0.34, 0.34, 0.03, mat("#454a52", 0.6, 0.5), x, -0.09, z, 18);
    scene.add(manhole);
  }
  for (let i = 0; i < 5; i++) {
    scene.add(box(0.7, 0.04, 0.16, mat("#3d434d", 0.7), 2 + i * 1.8, -0.09, 5.55)); // rãnh thoát nước
  }
  // đèn giao thông 4 góc + đếm ngược
  scene.add(buildTrafficLight(refs, 18.15, 12.75, Math.PI, "EW")); // cho xe đi đông
  scene.add(buildTrafficLight(refs, 9.85, 4.65, 0, "EW")); // cho xe đi tây
  scene.add(buildTrafficLight(refs, 18.15, 4.65, -Math.PI / 2, "NS")); // cho xe đi nam
  scene.add(buildTrafficLight(refs, 9.85, 12.75, Math.PI / 2, "NS")); // cho xe đi bắc
  {
    const canvas = document.createElement("canvas");
    canvas.width = 128; canvas.height = 128;
    const tex = new THREE.CanvasTexture(canvas);
    refs.countdown = { canvas, tex, last: -1 };
    for (const [x, z, ry] of [[18.15, 12.75, Math.PI], [9.85, 4.65, 0]] as const) {
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62, 0.62),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }),
      );
      board.position.set(x, 2.15, z);
      board.rotation.y = ry + Math.PI;
      scene.add(board);
    }
  }
  // biển tên đường ở góc quán + biển cấm dừng
  const streetSign = (text: string, x: number, z: number, ry: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    g.add(cyl(0.04, 0.05, 3.1, mat("#3d434d", 0.55, 0.6), 0, 1.55, 0, 8));
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 0.46, 0.07),
      new THREE.MeshStandardMaterial({
        map: signTexture(text, "#1d5a8a"), emissive: "#ffffff",
        emissiveMap: signTexture(text, "#1d5a8a"), emissiveIntensity: night ? 0.65 : 0.12,
      }),
    );
    board.position.y = 2.95;
    g.add(board);
    scene.add(g);
  };
  streetSign(streetNameEW(0).toUpperCase(), 9.7, 4.55, 0.5);
  streetSign(streetNameNS(0).toUpperCase(), 9.7, 4.55, 0.5 + Math.PI / 2);
  {
    const pole = cyl(0.035, 0.045, 2.5, mat("#3d434d", 0.55, 0.6), -7.5, 1.25, 4.8, 8);
    scene.add(pole);
    const disc = cyl(0.34, 0.34, 0.05, new THREE.MeshStandardMaterial({
      color: "#c93a2a", emissive: "#c93a2a", emissiveIntensity: night ? 0.5 : 0.1,
    }), -7.5, 2.55, 4.8, 24);
    disc.rotation.x = Math.PI / 2;
    scene.add(disc);
    scene.add(box(0.5, 0.11, 0.06, mat("#ffffff", 0.6), -7.5, 2.55, 4.84));
  }
  // đèn đường + cây + cột điện/dây điện dọc hai đường chính
  for (let i = -3; i <= 3; i++) {
    if (i !== 0) {
      const lamp = buildLampPost(night, i % 2 ? 1 : -1);
      lamp.position.set(i * 13, 0, 4.75);
      scene.add(lamp);
      const lamp2 = buildLampPost(night, i % 2 ? -1 : 1);
      lamp2.position.set(i * 13 + 6, 0, 12.65);
      lamp2.rotation.y = Math.PI;
      scene.add(lamp2);
    }
    const tree = buildStreetTree(0.95 + (i % 3) * 0.12, refs.treeTops);
    tree.position.set(i * 13 - 6, 0, 4.7);
    if (Math.abs(tree.position.x) > 8.5) scene.add(tree);
    const tree2 = buildStreetTree(1.05, refs.treeTops);
    tree2.position.set(18.1, 0, i * 13 + 18);
    scene.add(tree2);
  }
  {
    const wireMat2 = new THREE.LineBasicMaterial({ color: "#14161c", transparent: true, opacity: 0.8 });
    const poleTops: THREE.Vector3[] = [];
    for (let i = -3; i <= 3; i++) {
      const x = i * 14 - 7;
      scene.add(cyl(0.07, 0.09, 5.6, mat("#5d5248", 0.95), x, 2.8, 13.1, 8));
      scene.add(box(1.5, 0.09, 0.09, mat("#5d5248", 0.95), x, 5.25, 13.1));
      poleTops.push(new THREE.Vector3(x, 5.35, 13.1));
    }
    for (let i = 1; i < poleTops.length; i++) {
      const a = poleTops[i - 1] as THREE.Vector3;
      const b = poleTops[i] as THREE.Vector3;
      for (const off of [-0.6, 0, 0.6]) {
        const pts: THREE.Vector3[] = [];
        for (let sIdx = 0; sIdx <= 12; sIdx++) {
          const t = sIdx / 12;
          pts.push(new THREE.Vector3(
            a.x + (b.x - a.x) * t + off,
            a.y - Math.sin(t * Math.PI) * 0.55,
            a.z,
          ));
        }
        scene.add(new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts), wireMat2));
      }
    }
  }
  // xe máy đậu hàng dọc vỉa hè góc quán
  for (let i = 0; i < 5; i++) {
    const parked = buildMotorbike();
    parked.position.set(8.6, 0, -3.4 + i * 1.35);
    parked.rotation.y = Math.PI / 2 + (i % 2 ? 0.08 : -0.06);
    parked.scale.setScalar(0.92);
    scene.add(parked);
  }
  // xe đẩy hàng rong góc phố
  {
    const cart = new THREE.Group();
    cart.position.set(-8.8, 0, 4.35);
    cart.rotation.y = 0.25;
    cart.add(box(1.5, 0.75, 0.8, mat("#8a6b4a", 0.85), 0, 0.72, 0, 0.02));
    cart.add(box(1.7, 0.06, 1.05, mat("#c94f42", 0.9), 0, 1.85, 0));
    for (const sx of [-1, 1]) {
      cart.add(cyl(0.03, 0.03, 1.1, mat("#5d4630", 0.9), sx * 0.68, 1.3, 0.4, 6));
      const wheel = cyl(0.26, 0.26, 0.07, mat("#2c2f35", 0.7), sx * 0.55, 0.26, 0, 16);
      wheel.rotation.z = Math.PI / 2;
      cart.add(wheel);
    }
    for (let i = 0; i < 5; i++) {
      cart.add(ball(0.17, mat(["#d9a03c", "#3a7040", "#c94f42", "#e8dcc4", "#7a9a4a"][i] ?? "#d9a03c", 0.85),
        -0.55 + i * 0.28, 1.18, 0, 0.7));
    }
    scene.add(cart);
  }

  // ---- giao thông qua ngã tư: xe máy chủ đạo, ô tô/taxi, xe đạp, giao hàng, buýt/tải ----
  {
    const routes = buildRoutes(threeWay);
    const densityMul = citySettings.density === "dense" ? 1.35 : citySettings.density === "sparse" ? 0.65 : 1;
    const qualityCount = citySettings.quality === "low" ? 11 : citySettings.quality === "high" ? 24 : 17;
    const totalVehicles = Math.round(qualityCount * densityMul);
    const rng = rngFrom(hashSeed(citySettings.seed, 60606));
    const bikeColors = ["#c94f42", "#2f6fb4", "#3d8b5f", "#d9a03c", "#8a8f98", "#6d5bb0", "#e5484d", "#2ee6c8"];
    const makeVehicle = (idx: number): TrafficVehicle => {
      const roll = rng();
      const group = new THREE.Group();
      let length = 1.7;
      let cruise = 4.6 + rng() * 1.8;
      let lights: { brakeMats: THREE.MeshStandardMaterial[]; indicatorMats: THREE.MeshStandardMaterial[] };
      if (roll < 0.58) {
        const bike = buildMotorbike();
        bike.scale.setScalar(0.92);
        const rider = buildPerson({
          skin: SKIN[idx % SKIN.length] ?? "#e0a878", hair: "#201612",
          shirt: bikeColors[idx % bikeColors.length] ?? "#c94f42",
          seated: true, longHair: idx % 3 === 0,
        });
        rider.position.set(-0.12, 0.38, 0);
        rider.rotation.y = Math.PI / 2;
        bike.add(rider);
        bike.add(ball(0.145, mat(bikeColors[(idx + 2) % bikeColors.length] ?? "#2f6fb4", 0.35), -0.12, 1.32, 0, 0.82));
        if (roll > 0.46) {
          // xe giao hàng: thùng xanh sau lưng
          bike.add(box(0.52, 0.52, 0.52, mat("#2f9e5f", 0.6), -0.72, 1.05, 0, 0.03));
        }
        group.add(bike);
        lights = addVehicleLights(group, 0.72, 0.68, 0.02, night);
      } else if (roll < 0.82) {
        const isTaxi = roll > 0.74;
        const car = buildCar(isTaxi ? "#d9a03c" : (bikeColors[idx % bikeColors.length] ?? "#31556e"));
        if (isTaxi) car.add(box(0.5, 0.16, 0.3, mat("#f2ead8", 0.4), -0.12, 1.36, 0, 0.03));
        group.add(car);
        length = 2.7;
        cruise = 5.2 + rng() * 1.6;
        lights = addVehicleLights(group, 1.26, 0.55, 0.38, night);
      } else if (roll < 0.9) {
        const bicycle = buildBicycle(bikeColors[idx % bikeColors.length] ?? "#3d8b5f");
        const cyclist = buildPerson({
          skin: "#e0a878", hair: "#201612", shirt: "#c9749b", seated: true, longHair: true,
        });
        cyclist.position.set(-0.08, 0.42, 0);
        cyclist.rotation.y = Math.PI / 2;
        bicycle.add(cyclist);
        group.add(bicycle);
        length = 1.15;
        cruise = 2.1 + rng() * 0.7;
        lights = addVehicleLights(group, 0.48, 0.62, 0.01, night);
      } else if (roll < 0.96) {
        group.add(buildBus(idx % 2 ? "#2f7a8a" : "#c9743a"));
        length = 4.8;
        cruise = 4.4 + rng();
        lights = addVehicleLights(group, 2.32, 0.7, 0.55, night);
      } else {
        group.add(buildTruck("#31556e"));
        length = 4.4;
        cruise = 4.2 + rng();
        lights = addVehicleLights(group, 2.14, 0.7, 0.5, night);
      }
      scene.add(group);
      const route = routes[Math.floor(rng() * routes.length)] ?? (routes[0] as TrafficRoute);
      return {
        group, route, dist: rng() * route.total * 0.92,
        speed: cruise * 0.7, cruise, length,
        brakeMats: lights.brakeMats, indicatorMats: lights.indicatorMats, wait: 0,
      };
    };
    if (!opts.vipTier) for (let i = 0; i < totalVehicles; i++) refs.traffic.push(makeVehicle(i));
    refs.respawnVehicle = (v: TrafficVehicle) => {
      const route = routes[Math.floor(Math.random() * routes.length)] ?? (routes[0] as TrafficRoute);
      v.route = route;
      v.dist = -Math.random() * 14;
      v.speed = v.cruise * 0.6;
    };
  }
  // người đi bộ: qua vạch zebra theo đèn + đi vỉa hè (không cần trong phòng VIP)
  if (!opts.vipTier) {
    const crossDefs: Array<{ axis: "EW" | "NS"; from: [number, number]; to: [number, number] }> = [
      { axis: "NS", from: [9.75, 4.55], to: [9.75, 12.85] },
      { axis: "NS", from: [18.25, 12.85], to: [18.25, 4.55] },
      { axis: "EW", from: [10.15, 4.45], to: [17.85, 4.45] },
      { axis: "EW", from: [17.85, 12.95], to: [10.15, 12.95] },
    ];
    crossDefs.forEach((def, i) => {
      for (let k = 0; k < 2; k++) {
        const person = buildPerson({
          skin: SKIN[(i + k) % SKIN.length] ?? "#f2c79b", hair: "#201612",
          shirt: SHIRTS[(i * 2 + k) % SHIRTS.length] ?? "#c94f42", longHair: (i + k) % 2 === 0,
        });
        scene.add(person);
        refs.pedestrians.push({
          group: person, mode: "cross", axis: def.axis,
          from: new THREE.Vector3(def.from[0] + (k ? 0.35 : -0.2), 0, def.from[1]),
          to: new THREE.Vector3(def.to[0] + (k ? -0.2 : 0.35), 0, def.to[1]),
          t: k * 0.45, speed: 0.11 + k * 0.03, state: "wait", phase: i * 1.7 + k,
        });
      }
    });
    for (let i = 0; i < 4; i++) {
      const person = buildPerson({
        skin: SKIN[i % SKIN.length] ?? "#f2c79b", hair: "#201612",
        shirt: SHIRTS[(i + 3) % SHIRTS.length] ?? "#3d8b5f", longHair: i % 2 === 1,
      });
      scene.add(person);
      const alongEW = i < 2;
      refs.pedestrians.push({
        group: person, mode: "sidewalk", axis: alongEW ? "EW" : "NS",
        from: alongEW ? new THREE.Vector3(-26, 0, 4.62) : new THREE.Vector3(9.85, 0, -22),
        to: alongEW ? new THREE.Vector3(26, 0, 4.62) : new THREE.Vector3(9.85, 0, 30),
        t: i * 0.23, speed: 0.016 + i * 0.004, state: "walk", phase: i * 2.3,
      });
    }
  }

  // vệt sáng phản chiếu trên gạch ướt dưới dây đèn
  const glowTex = canvasTexture(128, 128, (g, w, h) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, "rgba(255,180,90,0.55)");
    grad.addColorStop(1, "rgba(255,180,90,0)");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
  for (const [x, z, s] of [[-3.5, 0.6, 5], [2.5, 0.8, 5], [5.6, 0.2, 3.4], [-6.4, 3.4, 3]] as const) {
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(s, s * 0.72),
      new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(x, 0.012, z);
    glow.renderOrder = 1;
    scene.add(glow);
  }

  // ---- nhà phố phía sau ----
  const wallTex = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = "#a08b62"; g.fillRect(0, 0, w, h);
    for (let s = 0; s < 60; s++) {
      g.fillStyle = `rgba(${90 + Math.random() * 60},${80 + Math.random() * 40},50,${0.05 + Math.random() * 0.12})`;
      g.beginPath();
      g.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 90, 14 + Math.random() * 60, Math.random(), 0, 7);
      g.fill();
    }
    g.fillStyle = "rgba(70,110,100,0.16)";
    g.fillRect(0, h * 0.72, w, h * 0.28);
  });
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex, roughness: 0.92, color: opts.visual?.facade ?? "#ffffff",
  });
  const facade = new THREE.Group();
  facade.add(box(7.6, 7.4, 0.5, wallMat, -4.4, 3.7, -5.1)); // khối trái
  facade.add(box(4.4, 7.4, 0.5, wallMat, 6.2, 3.7, -5.1)); // khối phải
  facade.add(box(4.6, 3.6, 0.5, wallMat, 1.7, 5.6, -5.1)); // phía trên cửa quán
  // nội thất quán nhìn qua cửa mở
  const inner = box(4.6, 3.8, 0.3, mat("#2c2118", 0.95), 1.7, 1.9, -7.4);
  facade.add(inner);
  facade.add(box(4.6, 0.12, 2.6, mat("#4a3a28", 0.9), 1.7, 0.06, -6.2));
  for (let shelf = 0; shelf < 3; shelf++) {
    facade.add(box(3.6, 0.06, 0.34, mat("#5d4630", 0.85), 1.7, 1.15 + shelf * 0.62, -7.1));
    for (let b = 0; b < 9; b++) {
      const bottleColors = ["#7a4a1e", "#3d5a34", "#8a2f28", "#c8b96a"];
      facade.add(cyl(0.05, 0.05, 0.3, mat(bottleColors[(b + shelf) % 4] ?? "#7a4a1e", 0.3), 0.15 + b * 0.39, 1.33 + shelf * 0.62, -7.1, 8));
    }
  }
  facade.add(box(2.4, 0.95, 0.7, mat("#6b6f76", 0.45, 0.6), 1.2, 0.48, -5.9, 0.02)); // quầy inox
  // cửa cuốn kéo một nửa bên trái cửa quán
  const shutterTex = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = "#3f5a52"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 14) {
      g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, y + 10, w, 4);
      g.fillStyle = "rgba(255,255,255,0.1)"; g.fillRect(0, y, w, 3);
    }
  });
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.5, 0.08),
    new THREE.MeshStandardMaterial({ map: shutterTex, roughness: 0.55, metalness: 0.4 }));
  shutter.position.set(-0.95, 1.95, -4.82);
  shutter.castShadow = true;
  facade.add(shutter);
  // cửa sổ tầng trên, vài ô sáng đèn
  for (const [x, lit] of [[-6.6, true], [-4.6, false], [-2.6, true], [5.2, false], [7.1, true]] as const) {
    facade.add(box(1.15, 1.5, 0.12, mat("#3a3f45", 0.7), x, 5.9, -4.82));
    const pane = box(0.95, 1.3, 0.06,
      lit ? new THREE.MeshStandardMaterial({ color: "#5a421e", emissive: "#ffb45e", emissiveIntensity: 0.85, roughness: 0.4 })
        : mat("#141c2c", 0.25, 0.2), x, 5.9, -4.78);
    pane.castShadow = false;
    facade.add(pane);
    facade.add(box(0.05, 1.3, 0.05, mat("#3a3f45", 0.7), x, 5.9, -4.74));
  }
  // ban công + quần áo phơi
  facade.add(box(4.6, 0.14, 0.9, mat("#8a7a5e", 0.9), -4.6, 4.85, -4.45));
  for (let i = 0; i < 12; i++) facade.add(cyl(0.018, 0.018, 0.62, mat("#2e333b", 0.6, 0.5), -6.7 + i * 0.38, 5.2, -4.05, 6));
  const clothes = ["#d8d3c8", "#7fa8c9", "#c9749b", "#e8e2d2"];
  clothes.forEach((c, i) => {
    const cloth = box(0.52, 0.66, 0.03, mat(c, 0.95), -6.2 + i * 0.85, 5.32, -4.02);
    cloth.rotation.x = 0.05 * (i % 2 ? 1 : -1);
    facade.add(cloth);
  });
  scene.add(facade);

  // biển hiệu viết tay (chữ thật của quán)
  const signTex = canvasTexture(1024, 256, (g, w, h) => {
    g.fillStyle = opts.visual?.signBg ?? "#efe3c8"; g.fillRect(0, 0, w, h);
    for (let s = 0; s < 40; s++) {
      g.fillStyle = `rgba(140,110,70,${0.04 + Math.random() * 0.1})`;
      g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 30 + Math.random() * 90, 10 + Math.random() * 30, 0, 0, 7); g.fill();
    }
    g.strokeStyle = opts.visual?.signFg ?? "#a83a32"; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = opts.visual?.signFg ?? "#a83a32";
    g.font = `900 ${(opts.visual?.signText?.length ?? 11) > 18 ? 74 : 118}px 'Be Vietnam Pro', sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(opts.visual?.signText ?? "QUÁN CHÚ BA", w / 2, h / 2 - 34);
    g.fillStyle = opts.visual?.signFg ?? "#5d4630";
    g.font = "700 44px 'Be Vietnam Pro', sans-serif";
    g.fillText(opts.tierName.toUpperCase(), w / 2, h / 2 + 66);
  });
  const sign = new THREE.Mesh(new RoundedBoxGeometry(5.6, 1.4, 0.14, 2, 0.04),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 }));
  sign.position.set(1.2, 4.45, -4.72);
  if (tier >= 1 || (opts.visual?.upgradeLevels?.facade ?? 0) >= 1) {
    // viền đèn quanh biển hiệu khi quán ổn định trở lên
    const trim = new THREE.Mesh(new THREE.BoxGeometry(5.72, 1.52, 0.06),
      new THREE.MeshStandardMaterial({
        color: "#4a320e", emissive: tier >= 9 ? "#ffc93c" : "#ff9a3c",
        emissiveIntensity: tier >= 9 ? 1.5 : 0.8, roughness: 0.5,
      }));
    trim.position.set(1.2, 4.45, -4.8);
    scene.add(trim);
    sign.scale.setScalar(1 + Math.min(0.22, tier * 0.025));
  }
  sign.rotation.z = -0.012;
  sign.castShadow = true;
  scene.add(sign);

  // mái bạt nghiêng
  const awningTex = canvasTexture(256, 256, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? "#7d9484" : "#cfc4a6";
      g.fillRect((i * w) / 8, 0, w / 8, h);
    }
    g.fillStyle = "rgba(60,50,30,0.18)";
    for (let s = 0; s < 26; s++) g.fillRect(Math.random() * w, Math.random() * h, 18 + Math.random() * 50, 6);
  });
  awningTex.wrapS = awningTex.wrapT = THREE.RepeatWrapping;
  awningTex.repeat.set(3, 1);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.06, 3.4),
    new THREE.MeshStandardMaterial({
      map: awningTex, roughness: 0.9, side: THREE.DoubleSide,
      color: opts.visual?.awning ?? "#ffffff",
    }));
  awning.position.set(0, 3.42, -3.35);
  awning.rotation.x = 0.21;
  awning.castShadow = true;
  awning.receiveShadow = true;
  scene.add(awning);
  for (const x of [-6.4, 6.4]) scene.add(cyl(0.035, 0.035, 3.1, mat("#4a4f57", 0.5, 0.6), x, 1.55, -1.85, 8));

  // dây đèn vàng võng xuống
  const bulbGeo = new THREE.SphereGeometry(0.05, 12, 10);
  const wireMat = mat("#14161c", 0.8);
  const stringLight = (from: THREE.Vector3, to: THREE.Vector3, sag: number, count: number) => {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      points.push(p);
    }
    const wire = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 32, 0.012, 5), wireMat);
    scene.add(wire);
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      const bm = new THREE.MeshStandardMaterial({
        color: "#6b4a1e", emissive: "#ffb45e", emissiveIntensity: 2.4, roughness: 0.4,
      });
      refs.bulbs.push(bm);
      const bulb = new THREE.Mesh(bulbGeo, bm);
      bulb.position.copy(p).y -= 0.09;
      scene.add(bulb);
      scene.add(cyl(0.016, 0.016, 0.07, wireMat, p.x, p.y - 0.03, p.z, 6));
    }
  };
  stringLight(new THREE.Vector3(-6.6, 3.25, -1.8), new THREE.Vector3(6.6, 3.25, -1.8), 0.42, 13);
  stringLight(new THREE.Vector3(-6.6, 3.1, 1.9), new THREE.Vector3(6.6, 3.1, 1.9), 0.5, 13);
  stringLight(new THREE.Vector3(-6.6, 3.25, -1.8), new THREE.Vector3(-6.6, 3.1, 1.9), 0.3, 6);
  stringLight(new THREE.Vector3(6.6, 3.25, -1.8), new THREE.Vector3(6.6, 3.1, 1.9), 0.3, 6);
  for (const [x, z] of [[-6.6, 1.9], [6.6, 1.9]] as const) {
    scene.add(cyl(0.04, 0.05, 3.15, mat("#3d434d", 0.55, 0.5), x, 1.57, z, 8));
  }

  // ---- bàn khách + khách ngồi (trong phòng VIP không dựng bàn quán) ----
  (opts.vipTier ? [] : tables).forEach((tb, i) => {
    const [x, z] = tablePosFor(opts.visual)[i] ?? [0, 0];
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = (i % 3 - 1) * 0.07;
    group.add(buildTable(!!tb.customer, opts.visual?.tableColor, opts.visual?.chairColor));
    group.traverse((obj) => { obj.userData.tableId = tb.id; });
    scene.add(group);
    refs.tableGroups.set(tb.id, group);
  });

  // ---- bếp than + chú Ba + nhân vật chính ----
  const grill = new THREE.Group();
  grill.position.set((opts.visual?.kitchenSide ?? 1) * 5.7, 0, 0.9);
  grill.rotation.y = -0.35;
  const steel = mat("#565b63", 0.42, 0.75);
  grill.add(box(1.25, 0.34, 0.62, steel, 0, 0.62, 0, 0.02));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    grill.add(box(0.05, 0.48, 0.05, steel, sx * 0.55, 0.24, sz * 0.24));
  }
  const ember = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.05, 0.52), refs.ember);
  ember.position.set(0, 0.8, 0);
  grill.add(ember);
  for (let i = 0; i < 9; i++) {
    const barMesh = cyl(0.008, 0.008, 1.2, mat("#2c2f35", 0.4, 0.8), 0, 0.845, -0.24 + i * 0.06, 6);
    barMesh.rotation.z = Math.PI / 2;
    grill.add(barMesh);
  }
  for (let s = 0; s < 5; s++) {
    const skewer = cyl(0.008, 0.008, 0.72, mat("#c9a86a", 0.8), -0.42 + s * 0.21, 0.875, 0, 6);
    skewer.rotation.x = Math.PI / 2;
    grill.add(skewer);
    for (let mPiece = 0; mPiece < 4; mPiece++) {
      grill.add(ball(0.045, mat(mPiece % 2 ? "#8a4a26" : "#a85f30", 0.65),
        -0.42 + s * 0.21, 0.885, -0.16 + mPiece * 0.1, 0.8));
    }
  }
  scene.add(grill);

  const smokeTex = canvasTexture(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, "rgba(220,225,235,0.5)");
    grad.addColorStop(0.6, "rgba(200,208,222,0.18)");
    grad.addColorStop(1, "rgba(200,208,222,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  });
  for (let i = 0; i < 14; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, depthWrite: false, opacity: 0.3,
    }));
    sprite.userData.phase = i / 14;
    scene.add(sprite);
    refs.smoke.push(sprite);
  }

  const chuBa = buildPerson({
    skin: "#d99e6e", hair: "#b8b4ac", grayHair: true, shirt: "#6b5a44",
    pants: "#3c3830", apron: true,
  });
  chuBa.position.set((opts.visual?.kitchenSide ?? 1) * 5.55, 0, -0.15);
  chuBa.rotation.y = 0.5;
  chuBa.userData.home = new THREE.Vector3((opts.visual?.kitchenSide ?? 1) * 5.55, 0, -0.15);
  chuBa.userData.homeRot = 0.5;
  refs.npcs.set("chuba", chuBa);
  scene.add(chuBa);

  const hero = buildPerson({
    skin: SKIN[character.skin] ?? SKIN[0] ?? "#f2c79b",
    hair: HAIR[character.hair] ?? HAIR[0] ?? "#201612",
    shirt: OUTFIT[character.outfit] ?? OUTFIT[0] ?? "#1e7fd9",
    longHair: character.gender === "nu",
    apron: true,
  });
  if (opts.roam && opts.roamState) {
    // đi dạo thế giới mở: nhân vật đứng, điều khiển tự do quanh quán/khu phố
    const roamHero = buildPerson({
      skin: SKIN[character.skin] ?? SKIN[0] ?? "#f2c79b",
      hair: HAIR[character.hair] ?? HAIR[0] ?? "#201612",
      shirt: OUTFIT[character.outfit] ?? OUTFIT[0] ?? "#1e7fd9",
      longHair: character.gender === "nu",
      apron: !opts.customerMode,
    });
    roamHero.position.set(opts.roamState.x, 0, opts.roamState.z);
    roamHero.rotation.y = opts.roamState.heading;
    scene.add(roamHero);
    refs.hero = roamHero;
    // người lái ngồi sẵn trên xe (hiện khi lên xe)
    const rider = buildPerson({
      skin: SKIN[character.skin] ?? SKIN[0] ?? "#f2c79b",
      hair: HAIR[character.hair] ?? HAIR[0] ?? "#201612",
      shirt: OUTFIT[character.outfit] ?? OUTFIT[0] ?? "#1e7fd9",
      longHair: character.gender === "nu",
      seated: true,
    });
    rider.visible = false;
    refs.bikeRider = rider;
    scene.add(rider);
  }
  if (opts.customerMode || opts.roam) {
    if (!opts.roam) {
      // nhập vai khách: nhân vật ngồi ở bàn giữa hàng sau
      const seatedHero = buildPerson({
        skin: SKIN[character.skin] ?? SKIN[0] ?? "#f2c79b",
        hair: HAIR[character.hair] ?? HAIR[0] ?? "#201612",
        shirt: OUTFIT[character.outfit] ?? OUTFIT[0] ?? "#1e7fd9",
        longHair: character.gender === "nu",
        seated: true,
      });
      seatedHero.position.set(0, 0.02, -2.12);
      scene.add(seatedHero);
      refs.hero = seatedHero;
    }
    const uniformTheme = opts.uniformTheme ?? "classic";
    const uniformColor = uniformTheme === "aodai" ? "#0f766e" : uniformTheme === "dress" ? "#7d1f3a"
      : uniformTheme === "vest" ? "#23262e" : uniformTheme === "vip" ? "#1c1c22" : "#2f9e5f";
    const linh = buildPerson({
      skin: "#f2c79b", hair: "#201612", shirt: uniformColor, longHair: true,
      apron: uniformTheme === "classic", uniform: uniformTheme, female: true, nameTag: true,
      bust: uniformTheme === "vip" ? 0.9 : uniformTheme === "dress" ? 0.65 : 0.25,
      glam: uniformTheme === "vip" || uniformTheme === "dress",
    });
    linh.position.set(1.55, 0, -0.4);
    linh.rotation.y = -0.7;
    linh.userData.home = new THREE.Vector3(1.55, 0, -0.4);
    linh.userData.homeRot = -0.7;
    // khay bưng món: hiện khi Linh mang món ra bàn của khách
    const tray = new THREE.Group();
    tray.position.set(0, 0.94, 0.36);
    tray.add(cyl(0.3, 0.3, 0.022, mat("#8a9099", 0.32, 0.85), 0, 0, 0, 24));
    tray.visible = false;
    linh.add(tray);
    refs.serverTray = tray;
    refs.server = linh;
    refs.npcs.set("linh", linh);
    scene.add(linh);
    const tuan = buildPerson({ skin: "#e0a878", hair: "#201612", shirt: "#1e7fd9", pants: "#2b3350" });
    tuan.position.set(-5.1, 0, 2.2);
    tuan.rotation.y = 0.9;
    tuan.userData.home = new THREE.Vector3(-5.1, 0, 2.2);
    tuan.userData.homeRot = 0.9;
    refs.npcs.set("tuan", tuan);
    scene.add(tuan);
    // Bác Năm — khách quen 20 năm, đứng cạnh bàn quen của bác
    const bacNam = buildPerson({
      skin: "#d99e6e", hair: "#b8b4ac", grayHair: true, shirt: "#31556e", pants: "#3c3830",
    });
    bacNam.position.set(4.5, 0, 1.15);
    bacNam.rotation.y = -Math.PI / 2;
    bacNam.userData.home = new THREE.Vector3(4.5, 0, 1.15);
    bacNam.userData.homeRot = -Math.PI / 2;
    refs.npcs.set("regular", bacNam);
    scene.add(bacNam);
  } else if (!opts.roam) {
    hero.position.set(4.55, 0, 1.85);
    hero.rotation.y = -0.85;
    // khay bưng món trên tay
    const tray = cyl(0.21, 0.21, 0.02, mat("#8a9099", 0.35, 0.8), 0.24, 0.92, 0.24, 20);
    hero.add(tray);
    hero.add(cyl(0.11, 0.08, 0.05, mat("#e9e2d2", 0.35), 0.24, 0.955, 0.24, 16));
    hero.add(ball(0.085, mat("#a86a35", 0.7), 0.24, 0.975, 0.24, 0.4));
    scene.add(hero);
    refs.hero = hero;
  }

  // nhân viên theo hạng quán: quán càng lớn càng đông người phục vụ
  const staffCount = opts.vipTier ? 0 : Math.min(4, Math.floor(tier / 2) + (tier >= 1 ? 1 : 0));
  const staffSpots: Array<[number, number, number]> = [
    [-4.9, -0.2, 0.8], [4.9, -1.6, -0.6], [-2.2, 2.6, 2.6], [2.4, 2.7, -2.4],
  ];
  for (let i = 0; i < staffCount; i++) {
    const spot = staffSpots[i];
    if (!spot) break;
    const theme = opts.uniformTheme ?? "classic";
    const femaleStaff = i % 2 === 1;
    const staff = buildPerson({
      skin: SKIN[i % SKIN.length] ?? "#e0a878",
      hair: HAIR[i % 3] ?? "#201612",
      shirt: theme === "classic" ? (femaleStaff ? "#8a3a30" : "#31556e")
        : theme === "aodai" ? (femaleStaff ? "#0f766e" : "#31556e")
        : theme === "dress" ? (femaleStaff ? "#7d1f3a" : "#23262e")
        : theme === "vest" ? "#23262e" : "#1c1c22",
      longHair: femaleStaff,
      apron: theme === "classic",
      uniform: femaleStaff ? theme : theme === "classic" ? "classic" : theme === "vip" ? "vip" : "vest",
      female: femaleStaff, nameTag: true,
      bust: femaleStaff ? (theme === "vip" ? 0.9 : theme === "dress" ? 0.65 : 0.25) : 0,
      glam: theme === "vip" || theme === "dress",
    });
    staff.position.set(spot[0], 0, spot[1]);
    staff.rotation.y = spot[2];
    scene.add(staff);
    refs.staffExtras.push({
      group: staff,
      spots: [
        [spot[0], spot[1]],
        [spot[0] * 0.55, spot[1] + (i % 2 ? 1.6 : -1.2)],
        [spot[0] * 0.8, 3.1],
        [i % 2 ? 4.4 : -4.4, 0.6],
      ],
      idx: 0,
      pauseUntil: performance.now() + 1500 + i * 1700,
    });
  }

  // ---- thùng đá, két bia, cây, xe máy, quạt ----
  const iceBox = new THREE.Group();
  iceBox.position.set(6.6, 0, 2.6);
  iceBox.rotation.y = -0.2;
  iceBox.add(box(0.95, 0.62, 0.62, mat("#2456c8", 0.4), 0, 0.31, 0, 0.04));
  iceBox.add(box(0.99, 0.1, 0.66, mat("#2f66d9", 0.38), 0, 0.66, 0, 0.04));
  iceBox.add(box(0.99, 0.05, 0.66, mat("#d8dde6", 0.5), 0, 0.58, 0));
  scene.add(iceBox);

  const crateColors = ["#2e6b4f", "#8a3a30", "#2e6b4f"];
  crateColors.forEach((c, i) => {
    const crate = box(0.62, 0.34, 0.46, mat(c, 0.55), -6.5, 0.17 + i * 0.35, -2.6, 0.02);
    crate.rotation.y = i * 0.09;
    scene.add(crate);
  });
  for (let b = 0; b < 6; b++) {
    scene.add(cyl(0.04, 0.04, 0.26, mat("#5a3d1e", 0.3), -6.68 + (b % 3) * 0.18, 1.18, -2.68 + Math.floor(b / 3) * 0.17, 8));
  }

  const plantSpots: Array<[number, number, number]> = [
    [-6.9, -4.1, 1.15], [-2.2, -4.2, 0.95], [4.3, -4.25, 1.05], [7.3, -3.9, 1.25], [-7.2, 0.6, 0.9],
  ];
  for (const [x, z, s] of plantSpots) {
    const plant = buildPlant(s);
    plant.position.set(x, 0, z);
    scene.add(plant);
  }

  const bike = buildMotorbike();
  bike.position.set(opts.roamState?.bikeX ?? -5.9, 0, opts.roamState?.bikeZ ?? 3.1);
  bike.rotation.y = opts.roamState?.bikeHeading ?? 0.5;
  addVehicleLights(bike, 0.78, 0.72, 0.02);
  scene.add(bike);
  refs.parkedBike = bike;
  // cột mốc nhiệm vụ: vòng sáng + mũi tên vàng nhấp nhô
  const marker = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.045, 10, 36),
    new THREE.MeshStandardMaterial({ color: "#8a6a10", emissive: "#ffc93c", emissiveIntensity: 1.8 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  marker.add(ring);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.5, 18),
    new THREE.MeshStandardMaterial({ color: "#8a6a10", emissive: "#ffc93c", emissiveIntensity: 2.2 }),
  );
  cone.rotation.x = Math.PI;
  cone.position.y = 1.9;
  marker.add(cone);
  marker.visible = false;
  scene.add(marker);
  refs.objectiveMarker = marker;

  // ---- tạp hoá Cô Sáu đối diện + cô chủ tiệm đứng trước cửa ----
  scene.add(buildTapHoa(night));
  {
    const coSau = buildPerson({
      skin: "#e0a878", hair: "#201612", shirt: "#ff8a3c", pants: "#4a3a5a",
      bun: true, apron: true, female: true,
    });
    coSau.position.set(2.3, 0, 12.75);
    coSau.rotation.y = Math.PI; // quay mặt về quán
    coSau.userData.home = new THREE.Vector3(2.3, 0, 12.75);
    coSau.userData.homeRot = Math.PI;
    refs.npcs.set("taphoa", coSau);
    scene.add(coSau);
  }

  // ---- cô Tư bán vé số: nón lá, quạt vé trên tay, túi đeo chéo, đi vòng quanh quán ----
  {
    const coVeSo = buildPerson({
      skin: "#d99e6e", hair: "#3a2a1a", shirt: "#c94a7a", pants: "#2e2a33",
      bun: true, female: true,
    });
    // nón lá
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.16, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: "#d9b878", roughness: 0.9, side: THREE.DoubleSide }),
    );
    hat.position.set(0, 1.78, 0);
    hat.castShadow = true;
    coVeSo.add(hat);
    coVeSo.add(cyl(0.345, 0.345, 0.015, mat("#b89a58", 0.9), 0, 1.705, 0, 24));
    // quạt vé số xòe trên tay phải: các tờ vé trắng viền màu
    const fan = new THREE.Group();
    fan.position.set(0.34, 1.02, 0.3);
    const fanColors = ["#f5ead6", "#f8d8e0", "#d8ecf8", "#fdf3c8", "#e2f5d8", "#f5ead6", "#f8e2c8"];
    fanColors.forEach((color, i) => {
      const ticket = box(0.13, 0.2, 0.006, mat(color, 0.85), 0, 0.1, 0);
      const pivot = new THREE.Group();
      pivot.rotation.z = -0.55 + i * 0.18;
      pivot.rotation.y = -0.25;
      ticket.position.y = 0.11;
      pivot.add(ticket);
      const stripe = box(0.13, 0.035, 0.008, mat("#c94a7a", 0.7), 0, 0.185, 0);
      pivot.add(stripe);
      fan.add(pivot);
    });
    coVeSo.add(fan);
    // túi đeo chéo đựng vé + tiền lẻ
    const bag = box(0.3, 0.24, 0.1, mat("#5a3a6b", 0.85), -0.24, 0.82, 0.14, 0.03);
    bag.rotation.z = 0.12;
    coVeSo.add(bag);
    const strap = box(0.05, 0.62, 0.02, mat("#3a2a4a", 0.85), -0.05, 1.18, 0.16);
    strap.rotation.z = 0.7;
    coVeSo.add(strap);
    // xấp vé dự phòng cầm tay trái
    const stack = box(0.14, 0.05, 0.2, mat("#f5ead6", 0.85), -0.34, 0.92, 0.24, 0.01);
    stack.rotation.y = 0.4;
    coVeSo.add(stack);
    // bảng vé cầm tay lớn, đọc rõ từ xa: "VÉ SỐ" + các dãy số in sẵn
    const boardTex = canvasTexture(256, 320, (g, w, h) => {
      g.fillStyle = "#fff7e6"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#c2185b"; g.fillRect(0, 0, w, 64);
      g.fillStyle = "#ffffff"; g.font = "900 40px 'Be Vietnam Pro', sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("🎟️ VÉ SỐ", w / 2, 34);
      g.font = "800 25px 'Be Vietnam Pro', sans-serif";
      const rows = ["16h15 · Miền Nam", "17h15 · Miền Trung", "18h15 · Miền Bắc", "10k / vé · mô phỏng"];
      rows.forEach((row, i) => {
        g.fillStyle = i % 2 ? "#fde7f1" : "#ffffff";
        g.fillRect(10, 78 + i * 56, w - 20, 48);
        g.fillStyle = "#7a103f";
        g.fillText(row, w / 2, 78 + i * 56 + 25);
      });
    });
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.58, 0.025),
      new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.7 }),
    );
    board.position.set(0.42, 1.08, 0.34);
    board.rotation.set(-0.12, -0.35, 0.08);
    board.castShadow = true;
    coVeSo.add(board);
    // bảng tên nổi trên đầu, luôn quay về camera (sprite)
    const plateTex = canvasTexture(512, 128, (g, w, h) => {
      g.fillStyle = "rgba(60,8,36,0.92)";
      g.beginPath(); g.roundRect(6, 14, w - 12, h - 28, 34); g.fill();
      g.strokeStyle = "#ff8fb8"; g.lineWidth = 5;
      g.beginPath(); g.roundRect(6, 14, w - 12, h - 28, 34); g.stroke();
      g.fillStyle = "#ffffff"; g.font = "900 46px 'Be Vietnam Pro', sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("🎟️ Cô Tư · Bán vé số", w / 2, h / 2 + 2);
    });
    const plate = new THREE.Sprite(new THREE.SpriteMaterial({ map: plateTex, transparent: true, depthTest: false }));
    plate.scale.set(1.55, 0.39, 1);
    plate.position.set(0, 2.18, 0);
    plate.renderOrder = 20;
    plate.name = "coTuNameplate";
    coVeSo.add(plate);
    coVeSo.position.set(-4.6, 0, 4.4);
    coVeSo.rotation.y = 0.6;
    coVeSo.userData.home = new THREE.Vector3(-4.6, 0, 4.4);
    coVeSo.userData.homeRot = 0.6;
    coVeSo.userData.routeIdx = 0;
    coVeSo.userData.pauseUntil = 0;
    refs.npcs.set("veso", coVeSo);
    scene.add(coVeSo);
  }

  // ---- loa kẹo kéo karaoke (cất góc quán, kéo ra cạnh bàn khi hát) ----
  {
    const speaker = buildKaraokeSpeaker(refs);
    speaker.position.set(6.35, 0, -2.95);
    speaker.rotation.y = -0.5;
    scene.add(speaker);
    refs.karaokeSpeaker = speaker;
    // mic cầm tay của người hát
    const mic = new THREE.Group();
    const micBody = cyl(0.022, 0.028, 0.2, mat("#23262e", 0.45, 0.4), 0, 0, 0, 12);
    mic.add(micBody);
    mic.add(ball(0.045, mat("#8a9099", 0.35, 0.7), 0, 0.13, 0));
    mic.add(cyl(0.03, 0.03, 0.025, mat("#d4af37", 0.35, 0.8), 0, 0.07, 0, 12));
    mic.position.set(0.3, 1.02, -1.82);
    mic.rotation.z = -0.5;
    mic.rotation.x = 0.35;
    mic.visible = false;
    scene.add(mic);
    refs.karaokeMic = mic;
  }

  // ---- bạn nhậu được gọi tới: tối đa 9 người, mỗi người một ghế riêng ----
  if (opts.customerMode) {
    const vip = !!opts.vipTier;
    // ghế phụ quanh bàn khách cho các ghế chéo (ghế chính đã có trong buildTable)
    if (!vip && opts.customerMode) {
      for (const seatIndex of [1, 3, 5, 7]) {
        const pose = guestSeatPose(seatIndex, false);
        const stool = buildStool("#c23a30");
        stool.position.set(pose.x, 0, pose.z);
        stool.rotation.y = pose.rot;
        scene.add(stool);
      }
    }
    if (vip) {
      // ghế rời phía trước sofa cho khách VIP thêm
      for (const seatIndex of [5, 6, 7, 9]) {
        const pose = guestSeatPose(seatIndex, true);
        const chair = new THREE.Group();
        chair.add(box(0.62, 0.14, 0.58, mat("#3a3a46", 0.8), 0, 0.42, 0, 0.05));
        chair.add(box(0.62, 0.7, 0.13, mat("#3a3a46", 0.8), 0, 0.78, -0.26, 0.05));
        chair.position.set(pose.x, 0, pose.z);
        chair.rotation.y = pose.rot;
        scene.add(chair);
      }
    }
    for (let slot = 0; slot < 9; slot++) {
      const shirtMatWalk = new THREE.MeshStandardMaterial({ color: "#1e7fd9", roughness: 0.8 });
      const shirtMatSeat = new THREE.MeshStandardMaterial({ color: "#1e7fd9", roughness: 0.8 });
      const femaleSlot = slot % 2 === 1;
      const walk = buildPerson({
        skin: SKIN[slot % SKIN.length] ?? "#e0a878", hair: "#201612", shirt: "#1e7fd9",
        pants: "#333c4d", longHair: femaleSlot, female: femaleSlot,
      });
      walk.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && (mesh.material as THREE.MeshStandardMaterial).color?.getHexString() === "1e7fd9") {
          mesh.material = shirtMatWalk;
        }
      });
      walk.traverse((obj) => { (obj as THREE.Mesh).castShadow = false; });
      walk.position.set(5.5 + slot * 0.55, 0, 12.7);
      walk.visible = false;
      scene.add(walk);
      const seat = buildPerson({
        skin: SKIN[slot % SKIN.length] ?? "#e0a878", hair: "#201612", shirt: "#1e7fd9",
        pants: "#333c4d", seated: true, longHair: femaleSlot, female: femaleSlot,
      });
      seat.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && (mesh.material as THREE.MeshStandardMaterial).color?.getHexString() === "1e7fd9") {
          mesh.material = shirtMatSeat;
        }
      });
      const pose = guestSeatPose(slot + 1, vip);
      seat.position.set(pose.x, pose.y, pose.z);
      seat.rotation.y = pose.rot;
      seat.userData.home = seat.position.clone();
      seat.userData.homeRot = pose.rot;
      seat.traverse((obj) => { (obj as THREE.Mesh).castShadow = false; });
      seat.visible = false;
      scene.add(seat);
      refs.buddyPool.push({ walk, seat, shirtMats: [shirtMatWalk, shirtMatSeat] });
      if (slot === 0) refs.npcs.set("buddy", seat);
    }
  }

  // ---- phòng VIP riêng + nhân viên phục vụ riêng ----
  if (opts.vipTier) {
    const vipRoom = buildVipRoom(opts.vipTier, night, opts.vipThemeId ?? "skyline", opts.vipThemeName ?? "", opts.vipLight ?? "warm");
    scene.add(vipRoom);
    refs.vipDoor = (vipRoom.getObjectByName("vipDoor") as THREE.Group | undefined) ?? null;
    const vipFemale = (opts.vipServerStyle ?? "nu") === "nu";
    const vipServer = buildPerson({
      skin: "#f2c79b", hair: "#201612",
      shirt: opts.vipServerColor ?? "#1c1c22",
      longHair: vipFemale,
      uniform: "vip", female: vipFemale, nameTag: true,
      bust: vipFemale ? 1 : 0, glam: true,
    });
    // nhân viên riêng đứng đón ở cửa phòng, bước tới sofa khi được gọi/bưng món
    vipServer.position.set(VIP_ROOM_POS[0] + 2.55, 0, 3.15);
    vipServer.rotation.y = 2.65;
    vipServer.userData.home = vipServer.position.clone();
    vipServer.userData.homeRot = 2.65;
    const tray = new THREE.Group();
    tray.position.set(0, 0.98, 0.36);
    tray.add(cyl(0.3, 0.3, 0.022, mat("#d4af37", 0.3, 0.85), 0, 0, 0, 24));
    vipServer.add(tray);
    refs.npcs.set("vipserver", vipServer);
    scene.add(vipServer);
    // người chơi ngồi sofa VIP, mic/loa chuyển vào phòng
    if (refs.hero && opts.customerMode && !opts.roam) {
      refs.hero.position.set(VIP_ROOM_POS[0] - 0.6, 0.3, -1.5);
      refs.hero.rotation.y = 0.12;
    }
    if (refs.hero && !opts.customerMode && !opts.roam) {
      // chủ quán xem trước nội thất: đứng trong phòng gần cửa
      refs.hero.position.set(VIP_ROOM_POS[0] + 1.9, 0, 2.6);
      refs.hero.rotation.y = -2.5;
    }
    if (refs.karaokeMic) refs.karaokeMic.position.set(VIP_ROOM_POS[0] - 0.3, 1.3, -1.15);
  }

  const bike2 = buildMotorbike();
  bike2.position.set(7.6, 0, 4.1);
  bike2.rotation.y = -1.15;
  bike2.scale.setScalar(0.94);
  scene.add(bike2);

  // quạt treo trong quán quay nhẹ
  const fan = new THREE.Group();
  fan.position.set(3.4, 2.75, -6.4);
  const fanRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 8, 28), mat("#3d434d", 0.5, 0.6));
  fan.add(fanRing);
  const blades = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const blade = ball(0.2, mat("#9aa1ab", 0.45, 0.5), 0, 0.16, 0, 1);
    blade.scale.set(0.55, 1, 0.12);
    const holder = new THREE.Group();
    holder.rotation.z = (i / 3) * Math.PI * 2;
    holder.add(blade);
    blades.add(holder);
  }
  fan.add(blades);
  fan.userData.blades = blades;
  scene.add(fan);
  refs.fan = fan;

  // cây đường phố + đèn đường bên trái
  const tree = new THREE.Group();
  tree.position.set(-8.3, 0, 2.2);
  tree.add(cyl(0.14, 0.2, 3.4, mat("#3d2f22", 0.95), 0, 1.7, 0, 10));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    tree.add(ball(0.85 + (i % 3) * 0.22, mat(i % 2 ? "#223d28" : "#2a4a30", 0.95),
      Math.cos(a) * 0.75, 3.9 + (i % 3) * 0.42, Math.sin(a) * 0.75, 0.82));
  }
  scene.add(tree);
  scene.add(cyl(0.05, 0.06, 4.6, mat("#3d434d", 0.55, 0.6), -8.6, 2.3, 4.6, 8));
  const lampHead = ball(0.11, new THREE.MeshStandardMaterial({
    color: "#6b5a2e", emissive: "#ffd9a0", emissiveIntensity: 2.2, roughness: 0.4,
  }), -8.6, 4.68, 4.6);
  scene.add(lampHead);
  if (!opts.vipTier) {
    const lampLight = new THREE.PointLight("#ffd9a0", 14, 12, 1.9);
    lampLight.position.set(-8.6, 4.6, 4.6);
    scene.add(lampLight);
  }

  // nhà phố đối diện + hai bên: mặt tiền màu, biển hiệu, ban công (không còn khối đen)
  if (!opts.vipTier) {
    const signs = SHOP_SIGNS[region] ?? SHOP_SIGNS.nam ?? [];
    const rngShop = rngFrom(hashSeed(citySettings.seed, 8181));
    let signIdx = 0;
    const nextSign = () => signs[signIdx++ % signs.length] ?? "TẠP HÓA";
    const signBgs = ["#c93a2a", "#1d7a4a", "#1d5a8a", "#b45a1e", "#7a3a8a", "#0f766e"];
    // đối diện quán, bên kia đường ngang (chừa ngã tư x>10)
    for (let x = -21; x < 8; x += 4.6) {
      if (x + 2.2 > -4.6 && x + 2.2 < 4.6) continue; // lô tạp hoá Cô Sáu đối diện quán
      const floors = 2 + Math.floor(rngShop() * 3);
      const house = buildShophouse(4.4, floors,
        SHOP_COLORS[Math.floor(rngShop() * SHOP_COLORS.length)] ?? "#f2dfae",
        nextSign(), signBgs[signIdx % signBgs.length] ?? "#c93a2a", night);
      house.position.set(x + 2.2, -0.1, 15.6);
      house.rotation.y = Math.PI;
      scene.add(house);
    }
    // bên kia đường dọc, nhìn sang quán
    for (let z = -13; z < 3; z += 4.6) {
      const floors = 2 + Math.floor(rngShop() * 3);
      const house = buildShophouse(4.4, floors,
        SHOP_COLORS[Math.floor(rngShop() * SHOP_COLORS.length)] ?? "#f2dfae",
        nextSign(), signBgs[signIdx % signBgs.length] ?? "#1d7a4a", night);
      house.position.set(20.6, -0.1, z + 2.2);
      house.rotation.y = -Math.PI / 2;
      scene.add(house);
    }
    // phía tây quán, cùng dãy phố
    for (let z = -12; z < 2; z += 4.8) {
      const floors = 2 + Math.floor(rngShop() * 2);
      const house = buildShophouse(4.6, floors,
        SHOP_COLORS[Math.floor(rngShop() * SHOP_COLORS.length)] ?? "#ead9c2",
        nextSign(), signBgs[signIdx % signBgs.length] ?? "#1d5a8a", night);
      house.position.set(-11.4, -0.1, z + 2.4);
      house.rotation.y = Math.PI / 2;
      scene.add(house);
    }
    // góc đông-nam ngã tư
    for (let x = 20; x < 30; x += 4.6) {
      const house = buildShophouse(4.4, 3,
        SHOP_COLORS[Math.floor(rngShop() * SHOP_COLORS.length)] ?? "#d9e8d8",
        nextSign(), signBgs[signIdx % signBgs.length] ?? "#b45a1e", night);
      house.position.set(x + 2.2, -0.1, 15.6);
      house.rotation.y = Math.PI;
      scene.add(house);
    }
  }

  // ---- quán tiến hóa theo hạng (Lv10/20/.../99) ----
  if (tier >= 1) {
    // bảng menu đứng + thêm cây xanh
    const menuBoard = box(0.72, 1.05, 0.06, mat("#2e2620", 0.85), -6.15, 0.55, 0.9, 0.02);
    menuBoard.rotation.y = 0.5;
    scene.add(menuBoard);
    const menuFace = box(0.6, 0.9, 0.02, mat("#e8dcc4", 0.9), -6.12, 0.56, 0.94);
    menuFace.rotation.y = 0.5;
    scene.add(menuFace);
  }
  if (tier >= 2) {
    // sân vườn: sàn gỗ, hàng rào cây, dù che bàn trước
    const deck = box(11.5, 0.07, 6.4, mat("#6b4e33", 0.85), 0, 0.035, 0.9);
    deck.receiveShadow = true;
    scene.add(deck);
    for (const x of [-5.9, 5.9]) {
      const hedge = ball(0.42, mat("#2e5d33", 0.95), x, 0.42, 4.05, 0.85);
      scene.add(hedge);
      scene.add(cyl(0.26, 0.2, 0.38, mat("#9a5b3c", 0.85), x, 0.19, 4.05, 12));
    }
    for (const x of [-1.85, 1.85]) {
      scene.add(cyl(0.035, 0.035, 2.3, mat("#5d4630", 0.8), x + 0.75, 1.15, 3.45, 8));
      const parasol = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.42, 10),
        mat("#a83a32", 0.85));
      parasol.position.set(x + 0.75, 2.42, 3.45);
      parasol.castShadow = true;
      scene.add(parasol);
    }
  }
  if (tier >= 3) {
    // nhà hàng gia đình: mặt kính, đèn lồng, thảm đỏ lối vào
    const glass = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.4, 0.06),
      new THREE.MeshPhysicalMaterial({
        color: "#bcd6e8", transparent: true, opacity: 0.22, roughness: 0.12, metalness: 0.1,
      }));
    glass.position.set(1.7, 1.85, -4.78);
    scene.add(glass);
    scene.add(box(2.2, 0.03, 2.6, mat("#7a2630", 0.95), 1.7, 0.03, -3.4));
    for (const x of [-4.6, -1.6, 4.6]) {
      const lantern = ball(0.21, new THREE.MeshStandardMaterial({
        color: "#7a2630", emissive: "#ff7a4a", emissiveIntensity: 0.9, roughness: 0.7,
      }), x, 2.85, -2.1, 1.15);
      scene.add(lantern);
      scene.add(cyl(0.012, 0.012, 0.4, mat("#14161c", 0.8), x, 3.2, -2.1, 6));
    }
  }
  if (tier >= 4) {
    // bể hải sản tươi sống phát sáng nhẹ
    const tank = new THREE.Group();
    tank.position.set(-6.3, 0, -3.4);
    tank.rotation.y = 0.35;
    tank.add(box(1.7, 0.75, 0.7, mat("#565b63", 0.45, 0.7), 0, 0.38, 0, 0.02));
    const water = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.62, 0.6),
      new THREE.MeshPhysicalMaterial({
        color: "#3e8fb8", transparent: true, opacity: 0.5, roughness: 0.1,
        emissive: "#1d5a7a", emissiveIntensity: 0.55,
      }));
    water.position.set(0, 1.08, 0);
    tank.add(water);
    for (let f = 0; f < 5; f++) {
      const fish = ball(0.09, mat(f % 2 ? "#d98a4a" : "#c9cdd4", 0.5),
        -0.55 + f * 0.27, 1.02 + (f % 2) * 0.14, 0, 0.55);
      fish.scale.z = 0.4;
      tank.add(fish);
    }
    scene.add(tank);
  }
  if (tier >= 5) {
    // biển dọc nhà hàng lớn + cột đèn trang trí
    const vertical = box(0.55, 3.1, 0.16, new THREE.MeshStandardMaterial({
      color: "#5a140e", emissive: "#c93a2a", emissiveIntensity: 0.55, roughness: 0.6,
    }), 8.15, 3.4, -4.4, 0.03);
    scene.add(vertical);
    for (const x of [-7.4, 7.4]) {
      scene.add(cyl(0.045, 0.055, 3.3, mat("#2e333b", 0.55, 0.6), x, 1.65, 4.3, 8));
      scene.add(ball(0.14, new THREE.MeshStandardMaterial({
        color: "#6b5a2e", emissive: "#ffd9a0", emissiveIntensity: 2, roughness: 0.4,
      }), x, 3.42, 4.3));
    }
  }
  if (tier >= 6) {
    // dấu hiệu chi nhánh: cột chỉ dẫn + thêm xe giao hàng
    scene.add(cyl(0.05, 0.05, 2.9, mat("#3d434d", 0.55, 0.6), 7.9, 1.45, 1.4, 8));
    const branchBoards = ["#f0a63c", "#3ecf6e", "#3ea6ff"];
    branchBoards.forEach((c, i) => {
      const board = box(1.15, 0.34, 0.07, new THREE.MeshStandardMaterial({
        color: "#221a13", emissive: c, emissiveIntensity: 0.5, roughness: 0.6,
      }), 7.9, 2.55 - i * 0.44, 1.4, 0.02);
      board.rotation.y = -0.4 + i * 0.25;
      scene.add(board);
    });
    const delivery = buildMotorbike();
    delivery.position.set(-7.6, 0, 4.4);
    delivery.rotation.y = 1.25;
    delivery.scale.setScalar(0.92);
    scene.add(delivery);
  }
  if (tier >= 7) {
    // khối nhà phụ chuỗi khu vực phía phải
    scene.add(box(4.2, 6.2, 4.5, mat("#4a4238", 0.92), 10.6, 3.1, -3.6));
    for (let r = 0; r < 3; r++) for (let cIdx = 0; cIdx < 3; cIdx++) {
      const pane = box(0.7, 0.9, 0.06, new THREE.MeshStandardMaterial({
        color: "#4a3a1a", emissive: "#ffb45e", emissiveIntensity: 0.6, roughness: 0.5,
      }), 9.4 + cIdx * 1.15, 1.8 + r * 1.7, -1.32);
      pane.castShadow = false;
      scene.add(pane);
    }
    const logoDisc = cyl(0.62, 0.62, 0.14, new THREE.MeshStandardMaterial({
      color: "#7a2630", emissive: "#f0a63c", emissiveIntensity: 0.7, roughness: 0.5,
    }), 10.6, 6.7, -2.2, 26);
    logoDisc.rotation.x = Math.PI / 2;
    scene.add(logoDisc);
  }
  if (tier >= 8) {
    // dải LED mặt tiền chuỗi toàn quốc + cờ
    const led = box(13.6, 0.09, 0.09, new THREE.MeshStandardMaterial({
      color: "#3a2a0e", emissive: "#ffb45e", emissiveIntensity: 1.6, roughness: 0.5,
    }), 0, 3.78, -4.78);
    scene.add(led);
    for (const x of [-5.5, 5.5]) {
      scene.add(cyl(0.03, 0.03, 3.6, mat("#8a9099", 0.4, 0.7), x, 5.6, -4.7, 8));
      const flag = box(0.95, 0.58, 0.03, mat("#c23a30", 0.9), x + 0.5, 7.05, -4.7);
      flag.rotation.y = 0.18;
      scene.add(flag);
    }
  }
  if (tier >= 9) {
    // tháp văn phòng bếp trung tâm phía sau + đèn pha kỷ niệm
    scene.add(box(5.5, 13, 5, mat("#232c3d", 0.9), -9.5, 6.5, -11));
    for (let r = 0; r < 6; r++) for (let cIdx = 0; cIdx < 4; cIdx++) {
      if ((r + cIdx) % 3 === 0) continue;
      const pane = box(0.7, 0.9, 0.06, new THREE.MeshStandardMaterial({
        color: "#4a3a1a", emissive: "#ffd9a0", emissiveIntensity: 0.75, roughness: 0.5,
      }), -11.2 + cIdx * 1.15, 2.4 + r * 1.9, -8.45);
      pane.castShadow = false;
      scene.add(pane);
    }
    for (const x of [-6.8, 6.8]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.85, 7.5, 18, 1, true),
        new THREE.MeshBasicMaterial({
          color: "#ffd9a0", transparent: true, opacity: 0.1,
          depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        }));
      beam.position.set(x, 4.2, 3.6);
      beam.rotation.z = x < 0 ? -0.32 : 0.32;
      scene.add(beam);
    }
  }

  // ---- phông nền theo cảnh vùng miền (module hóa) ----
  const backdrop = opts.visual?.backdrop ?? "city";
  const accent = opts.visual?.accent ?? "#f0a63c";
  if (backdrop === "mountain" || backdrop === "highland") {
    for (const [x, z, hgt] of [[-13, -9, 9], [-8, -12, 12], [11, -11, 10], [15, -8, 8]] as const) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(hgt * 0.62, hgt, 7),
        mat(backdrop === "highland" ? "#2a4034" : "#33415c", 0.95));
      peak.position.set(x, hgt / 2 - 0.2, z);
      scene.add(peak);
    }
    if (backdrop === "highland") {
      for (const x of [-9.5, 9.8, -11, 11.4]) {
        scene.add(cyl(0.09, 0.13, 1.6, mat("#3d2f22", 0.95), x, 0.8, 1.5, 8));
        const pine = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.6, 9), mat("#274e33", 0.95));
        pine.position.set(x, 2.8, 1.5);
        pine.castShadow = true;
        scene.add(pine);
      }
    }
  }
  if (backdrop === "sea" || backdrop === "island" || backdrop === "river" || backdrop === "port") {
    // mặt nước phía sau/bên hông + thuyền nhỏ
    const water = new THREE.Mesh(new THREE.PlaneGeometry(46, 14),
      new THREE.MeshStandardMaterial({
        color: "#17384e", roughness: 0.16, metalness: 0.1, envMapIntensity: 0.9,
        emissive: "#0d2c42", emissiveIntensity: 0.5,
      }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.1, -14.5);
    scene.add(water);
    const boat = new THREE.Group();
    boat.position.set(-10.5, 0.05, -6.5);
    boat.rotation.y = 0.6;
    const hull = box(2.6, 0.5, 0.85, mat("#6b4e33", 0.85), 0, 0.25, 0, 0.08);
    boat.add(hull);
    boat.add(box(1.1, 0.55, 0.7, mat("#8a6b4a", 0.85), -0.3, 0.75, 0, 0.04));
    boat.add(cyl(0.03, 0.03, 1.9, mat("#4a3a28", 0.9), 0.55, 1.25, 0, 8));
    const boatLamp = ball(0.09, new THREE.MeshStandardMaterial({
      color: "#6b5a2e", emissive: accent, emissiveIntensity: 1.8, roughness: 0.4,
    }), 0.55, 2.15, 0);
    boat.add(boatLamp);
    scene.add(boat);
    if (backdrop === "island") {
      for (const x of [-9.8, 10.2]) {
        const trunk = cyl(0.09, 0.14, 3.1, mat("#5d4630", 0.95), x, 1.55, 2.6, 8);
        trunk.rotation.z = x < 0 ? 0.14 : -0.14;
        scene.add(trunk);
        for (let frond = 0; frond < 6; frond++) {
          const a = (frond / 6) * Math.PI * 2;
          const leaf = ball(0.85, mat("#2e6b3a", 0.95),
            x + Math.cos(a) * 0.75, 3.35, 2.6 + Math.sin(a) * 0.75, 0.32);
          scene.add(leaf);
        }
      }
    }
    if (backdrop === "port") {
      // cần cẩu cảng phía xa
      scene.add(box(0.35, 7.5, 0.35, mat("#3d434d", 0.6, 0.6), 12.5, 3.75, -9));
      const jib = box(6.5, 0.3, 0.3, mat("#3d434d", 0.6, 0.6), 9.8, 7.4, -9);
      jib.rotation.z = 0.1;
      scene.add(jib);
      scene.add(cyl(0.02, 0.02, 3.4, mat("#22262e", 0.7), 7.2, 5.6, -9, 6));
      scene.add(box(1.5, 0.9, 0.9, mat("#8a4a30", 0.7), 7.2, 3.7, -9, 0.03));
    }
  }
  if (backdrop === "oldtown" || backdrop === "market") {
    // dãy đèn lồng + sạp chợ hai bên
    for (let i = 0; i < 7; i++) {
      const x = -9 + i * 3;
      const lantern = ball(0.2, new THREE.MeshStandardMaterial({
        color: "#7a2630", emissive: accent, emissiveIntensity: 0.95, roughness: 0.7,
      }), x, 3.55 - Math.abs(i - 3) * 0.12, 4.9, 1.18);
      scene.add(lantern);
    }
    for (const side of [-1, 1]) {
      const stall = new THREE.Group();
      stall.position.set(side * 9.3, 0, 0.6);
      stall.rotation.y = side * -0.35;
      stall.add(box(2.2, 0.85, 1.1, mat("#6b4e33", 0.88), 0, 0.45, 0, 0.02));
      const canopy = box(2.5, 0.07, 1.5, mat(accent, 0.9), 0, 1.95, 0);
      canopy.rotation.x = 0.16;
      stall.add(canopy);
      for (const sx of [-1, 1]) stall.add(cyl(0.035, 0.035, 1.95, mat("#4a3a28", 0.9), sx * 1.05, 0.98, 0.55, 8));
      for (let crateIdx = 0; crateIdx < 4; crateIdx++) {
        stall.add(ball(0.24, mat(["#3a7040", "#c94f42", "#d9a03c", "#7a9a4a"][crateIdx] ?? "#3a7040", 0.9),
          -0.75 + crateIdx * 0.5, 1.02, 0.1, 0.62));
      }
      scene.add(stall);
    }
  }
  if (backdrop === "garden") {
    for (const [x, z, sc] of [[-9.6, 1.8, 1.5], [9.8, 1.2, 1.35], [-10.4, -2.4, 1.2], [10.6, -2.8, 1.45]] as const) {
      const plant = buildPlant(sc);
      plant.position.set(x, 0, z);
      scene.add(plant);
    }
  }

  // ---- panel ảnh VIP (3 tấm trái/giữa/phải làm phông cảnh) ----
  const photoUrls = opts.visual?.photoUrls ?? [];
  if (photoUrls.some(Boolean)) {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    const spots: Array<[number, number, number]> = [
      [-8.2, 4.1, -9.5], [0, 4.6, -11], [8.2, 4.1, -9.5],
    ];
    photoUrls.slice(0, 3).forEach((url, i) => {
      if (!url) return;
      const spot = spots[i];
      if (!spot) return;
      const frame = box(7.5, 5.1, 0.18, mat("#2e2620", 0.85), spot[0], spot[1], spot[2] - 0.12, 0.03);
      frame.rotation.y = i === 0 ? 0.32 : i === 2 ? -0.32 : 0;
      scene.add(frame);
      loader.load(url, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 4.8),
          new THREE.MeshBasicMaterial({ map: tex }));
        panel.position.set(spot[0], spot[1], spot[2]);
        panel.rotation.y = i === 0 ? 0.32 : i === 2 ? -0.32 : 0;
        scene.add(panel);
      }, undefined, () => { /* ảnh hỏng: giữ khung trống, game vẫn chạy */ });
    });
  }

  // sao mờ
  if (!opts.vipTier) addOwnerOpsProps(scene, opts.visual);
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(240 * 3);
  for (let i = 0; i < 240; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 90;
    starPos[i * 3 + 1] = 16 + Math.random() * 26;
    starPos[i * 3 + 2] = -30 + Math.random() * 45;
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: "#cdd9f2", size: 0.09, transparent: true, opacity: 0.65, depthWrite: false,
  }));
  scene.add(stars);

  return refs;
}

/** Đặt các món đã gọi lên mặt bàn của người chơi (vai khách), kèm khói bốc cho món nóng. */
function syncServedDishes(
  scene: THREE.Scene, refs: SceneRefs, dishes: ServedDish[], tableIndex: number, vip = false,
  visual?: SceneVisual,
) {
  const key = `${vip ? "vip" : tableIndex}|${dishes.map((d) => `${d.id}${d.eaten ? "!" : ""}`).join(",")}`;
  if (key === refs.servedKey) return;
  refs.servedKey = key;
  if (refs.servedGroup) {
    scene.remove(refs.servedGroup);
    refs.servedGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    refs.servedGroup = null;
  }
  refs.steam = [];
  if (dishes.length === 0 || (!vip && tableIndex < 0)) return;
  const [tx, tz] = vip ? [VIP_ROOM_POS[0] - 0.6, -0.15] : (tablePosFor(visual)[tableIndex] ?? [0, 0]);
  const group = new THREE.Group();
  const cols = Math.min(3, dishes.length);
  const scale = dishes.length > 6 ? 0.78 : 1;
  dishes.forEach((dish, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const rows = Math.ceil(dishes.length / cols);
    const model = buildDishModel(dish.id, dish.eaten);
    const x = tx + (col - (cols - 1) / 2) * 0.32;
    const z = tz + (row - (rows - 1) / 2) * 0.3;
    model.position.set(x, vip ? 0.56 : 0.5, z);
    model.scale.setScalar(scale);
    group.add(model);
    if (model.userData.hot) {
      for (let s = 0; s < 3; s++) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getSteamTexture(), transparent: true, depthWrite: false, opacity: 0.4,
        }));
        sprite.scale.set(0.16, 0.16, 1);
        group.add(sprite);
        refs.steam.push({
          sprite,
          base: new THREE.Vector3(x, vip ? 0.74 : 0.68, z),
          phase: (i * 0.37 + s / 3) % 1,
        });
      }
    }
  });
  scene.add(group);
  refs.servedGroup = group;
}

function syncCustomers(scene: THREE.Scene, refs: SceneRefs, tables: SceneTable[], visual?: SceneVisual) {
  tables.forEach((tb, i) => {
    const existing = refs.customerGroups.get(tb.id);
    const key = tb.customer ? `${tb.customer.seed}` : "";
    if (existing && existing.userData.key === key) return;
    if (existing) {
      scene.remove(existing);
      refs.customerGroups.delete(tb.id);
    }
    if (!tb.customer) return;
    const [x, z] = tablePosFor(visual)[i] ?? [0, 0];
    const seed = tb.customer.seed;
    const group = new THREE.Group();
    const main = buildPerson({
      skin: SKIN[seed % SKIN.length] ?? "#e0a878",
      hair: HAIR[seed % 3] ?? "#201612",
      shirt: SHIRTS[seed % SHIRTS.length] ?? "#c94f42",
      longHair: seed % 3 === 0,
      seated: true,
    });
    main.position.set(x, 0.02, z - 0.82);
    main.rotation.y = (seed % 5 - 2) * 0.06;
    group.add(main);
    if (seed % 3 !== 1) {
      const friend = buildPerson({
        skin: SKIN[(seed + 1) % SKIN.length] ?? "#f2c79b",
        hair: HAIR[(seed + 2) % 3] ?? "#4a2c14",
        shirt: SHIRTS[(seed + 3) % SHIRTS.length] ?? "#3d8b5f",
        longHair: seed % 2 === 0,
        seated: true,
      });
      const side = seed % 2 === 0 ? -1 : 1;
      friend.position.set(x + side * 0.85, 0.02, z + 0.05);
      friend.rotation.y = side * -Math.PI / 2 + 0.1;
      group.add(friend);
    }
    group.traverse((obj) => { obj.userData.tableId = tb.id; });
    group.userData.key = key;
    scene.add(group);
    refs.customerGroups.set(tb.id, group);
  });
}

export function Tavern3D({ tables, overlays, character, onTableClick, resetNonce, tierIndex = 0, tierName = "Ốc · lẩu · đồ nướng vỉa hè", customerMode = false, visual, playerTableId = -1, servedDishes, servingDishIds, serverAt = "home", talkNpcId = null, speech = null, cameraPreset = "free", roam = false, roamState, objectivePos = null, karaokeOn = false, buddies = [], uniformTheme = "classic", vipTier = null, vipThemeId = "skyline", vipThemeName = "", vipServerStyle = "nu", vipServerColor, vipLight = "warm", onNpcClick, lotterySellerAllowed = true, streetEvent = null }: {
  tables: SceneTable[];
  overlays: TableOverlay[];
  character: SceneCharacter;
  onTableClick: (tableId: number) => void;
  resetNonce: number;
  tierIndex?: number;
  tierName?: string;
  customerMode?: boolean;
  visual?: SceneVisual;
  /** Bàn của người chơi ở vai khách: món đã gọi đặt lên bàn này. */
  playerTableId?: number;
  servedDishes?: ServedDish[];
  /** Món trên khay khi nhân viên bưng ra. */
  servingDishIds?: string[];
  /** Linh đang ở đâu: chờ / cạnh bàn khách / trong bếp / bưng món ra. */
  serverAt?: ServerAt;
  /** NPC đang giao lưu: bước lại gần bàn người chơi, quay mặt vào nhau. */
  talkNpcId?: string | null;
  /** Bong bóng thoại trên đầu người nói. */
  speech?: SpeechBubble | null;
  cameraPreset?: CameraPreset;
  /** Đi dạo thế giới mở góc nhìn thứ ba quanh quán/khu phố. */
  roam?: boolean;
  roamState?: RoamState;
  objectivePos?: [number, number] | null;
  /** Đang hát karaoke: loa kẹo kéo kéo ra cạnh bàn, LED/sóng âm/nốt nhạc, mic trên tay. */
  karaokeOn?: boolean;
  /** Các bạn nhậu được gọi tới bàn, mỗi người một ghế riêng. */
  buddies?: BuddyVisual[];
  uniformTheme?: UniformTheme;
  /** Tên hạng phòng VIP đang ở (null = sân quán thường). */
  vipTier?: string | null;
  vipThemeId?: string;
  vipThemeName?: string;
  vipServerStyle?: "nu" | "nam";
  vipServerColor?: string;
  vipLight?: VipLightMode;
  /** Bấm trực tiếp vào NPC trong cảnh 3D (veso/taphoa/chuba/...). */
  onNpcClick?: (npcId: string) => void;
  lotterySellerAllowed?: boolean;
  /** Tình huống bất ngờ đang diễn ra quanh quán (diễn viên 3D + bong bóng thoại). */
  streetEvent?: StreetEventVisual | null;
}) {
  const visualKey = visual
    ? `${visual.backdrop}|${visual.facade}|${visual.awning}|${visual.sky}|${(visual.photoUrls ?? []).join(",")}|${visual.styleId ?? ""}|${visual.layoutMode ?? ""}|${visual.boundaryOn ? 1 : 0}|${JSON.stringify(visual.upgradeLevels ?? {})}`
    : "";
  const mountRef = useRef<HTMLDivElement>(null);
  const overlayRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const clickRef = useRef(onTableClick);
  clickRef.current = onTableClick;
  const npcClickRef = useRef(onNpcClick);
  npcClickRef.current = onNpcClick;
  const lotteryAllowedRef = useRef(lotterySellerAllowed);
  lotteryAllowedRef.current = lotterySellerAllowed;
  const tablesRef = useRef(tables);
  tablesRef.current = tables;
  const overlaysRef = useRef(overlays);
  overlaysRef.current = overlays;
  const servedRef = useRef<{ dishes: ServedDish[]; tableId: number }>({ dishes: [], tableId: -1 });
  servedRef.current = { dishes: servedDishes ?? [], tableId: playerTableId };
  const servingRef = useRef<{ at: ServerAt; dishIds: string[]; talkNpcId: string | null; speech: SpeechBubble | null }>({
    at: "home", dishIds: [], talkNpcId: null, speech: null,
  });
  servingRef.current = {
    at: serverAt, dishIds: servingDishIds ?? [], talkNpcId, speech,
  };
  const speechRef = useRef<HTMLDivElement>(null);
  const cameraPresetRef = useRef<CameraPreset>(cameraPreset);
  cameraPresetRef.current = cameraPreset;
  const roamRef = useRef<{ roam: boolean; state: RoamState | undefined; objectivePos: [number, number] | null }>({
    roam: false, state: undefined, objectivePos: null,
  });
  roamRef.current = { roam, state: roamState, objectivePos };
  const karaokeRef = useRef(false);
  karaokeRef.current = karaokeOn;
  const buddiesRef = useRef<BuddyVisual[]>([]);
  buddiesRef.current = buddies;
  const streetEventRef = useRef<StreetEventVisual | null>(null);
  streetEventRef.current = streetEvent;
  const streetBubbleRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [cityNonce, setCityNonce] = useState(0);
  useEffect(() => subscribeCitySettings(() => setCityNonce((n) => n + 1)), []);
  const cameraApi = useRef<{ reset: () => void } | null>(null);
  const firstReset = useRef(true);

  useEffect(() => {
    if (firstReset.current) { firstReset.current = false; return; }
    cameraApi.current?.reset();
  }, [resetNonce]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      setWebglFailed(true);
      return;
    }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const qualityNow = getCitySettings().quality;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,
      vipTier || window.innerWidth < 640 ? 1
        : qualityNow === "low" ? 1 : qualityNow === "high" ? 1.5 : 1.15));
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.setAttribute("aria-label", "Quán nhậu 3D — kéo để xoay camera quanh quán");
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.22;

    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 120);
    // Trong phòng VIP camera phải ở TRONG phòng (phòng tại x=-42, tường z=4.1):
    // đứng gần cửa/minibar nhìn về sofa + bàn + TV karaoke.
    const HOME_POS = vipTier
      ? new THREE.Vector3(VIP_ROOM_POS[0] + 4.45, 2.72, 1.55)
      : visual?.cameraPos
        ? new THREE.Vector3(...visual.cameraPos)
        : new THREE.Vector3(8.6, 5.6, 14.6);
    const HOME_TARGET = vipTier
      ? new THREE.Vector3(VIP_ROOM_POS[0] - 1.05, 0.88, -1.45)
      : visual?.cameraTarget
        ? new THREE.Vector3(...visual.cameraTarget)
        : new THREE.Vector3(0.6, 0.8, 0.6);
    camera.position.copy(HOME_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(HOME_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = vipTier ? 1.2 : 5.5;
    controls.maxDistance = vipTier ? 9.5 : 34;
    controls.minPolarAngle = 0.32;
    controls.maxPolarAngle = 1.42; // không chui xuống mặt đất
    controls.minAzimuthAngle = vipTier ? -2.6 : -1.5; // không vòng ra sau nhà phố
    controls.maxAzimuthAngle = vipTier ? 2.6 : 1.5;
    controls.enablePan = true;
    controls.panSpeed = 0.7;
    controls.rotateSpeed = 0.75;
    controls.update();

    // ---- các góc camera ----
    const presetPose = (preset: CameraPreset): { pos: THREE.Vector3; target: THREE.Vector3 } => {
      if (vipTier) {
        const vx = VIP_ROOM_POS[0];
        if (preset === "pov") return { pos: new THREE.Vector3(vx - 0.6, 1.42, -1.3), target: new THREE.Vector3(vx + 2.3, 1.55, -3.7) };
        if (preset === "character") return { pos: new THREE.Vector3(vx + 1.7, 1.95, 1.35), target: new THREE.Vector3(vx - 0.7, 0.9, -1.3) };
        if (preset === "viptable") return { pos: new THREE.Vector3(vx - 0.55, 2.35, 2.15), target: new THREE.Vector3(vx - 0.6, 0.55, -0.7) };
        if (preset === "karaoke") return { pos: new THREE.Vector3(vx + 0.4, 1.6, 0.9), target: new THREE.Vector3(vx + 2.6, 1.85, -3.85) };
        if (preset === "top") return { pos: new THREE.Vector3(vx - 0.4, 3.25, 3.3), target: new THREE.Vector3(vx - 0.6, 0.2, -1.1) };
        return { pos: HOME_POS.clone(), target: HOME_TARGET.clone() };
      }
      if (preset === "pov") {
        return customerMode
          ? { pos: new THREE.Vector3(0, 1.36, -1.98), target: new THREE.Vector3(0.25, 0.85, 0.9) }
          : { pos: new THREE.Vector3(4.32, 1.68, 1.72), target: new THREE.Vector3(-0.5, 0.8, -0.2) };
      }
      if (preset === "owner") {
        return { pos: new THREE.Vector3(6.9, 2.75, -1.75), target: new THREE.Vector3(-0.6, 0.6, 0.35) };
      }
      if (preset === "neighbor") {
        return { pos: new THREE.Vector3(-1.2, 1.42, 2.3), target: new THREE.Vector3(0.25, 0.8, -1.35) };
      }
      if (preset === "character") {
        return customerMode
          ? { pos: new THREE.Vector3(0.66, 1.82, -3.55), target: new THREE.Vector3(-0.05, 0.85, -0.75) }
          : { pos: new THREE.Vector3(5.85, 2.2, 3.35), target: new THREE.Vector3(2.1, 0.8, 0.35) };
      }
      if (preset === "top") {
        return { pos: new THREE.Vector3(5, 21, 12), target: new THREE.Vector3(5, 0, 4) };
      }
      if (preset === "street") {
        return { pos: new THREE.Vector3(22.5, 3.4, 18.5), target: new THREE.Vector3(1.5, 1.1, 1.5) };
      }
      return { pos: HOME_POS.clone(), target: HOME_TARGET.clone() };
    };
    let currentPreset: CameraPreset = "free";
    let camAnim: {
      start: number; fromPos: THREE.Vector3; toPos: THREE.Vector3;
      fromTgt: THREE.Vector3; toTgt: THREE.Vector3; preset: CameraPreset;
    } | null = null;
    let resetRequested = false;
    const povLook = { yaw: 0, pitch: 0, dragging: false, lastX: 0, lastY: 0 };
    const applyPresetConstraints = (preset: CameraPreset) => {
      controls.enabled = preset !== "pov";
      if (vipTier) {
        // camera trong phòng: zoom/xoay vừa phòng, không xuyên tường/trần
        controls.minDistance = 1.1;
        controls.maxDistance = 9.5;
        controls.minPolarAngle = 0.22;
        controls.maxPolarAngle = 1.5;
        controls.minAzimuthAngle = -2.65;
        controls.maxAzimuthAngle = 2.65;
        controls.enablePan = preset === "free" || preset === "top";
        return;
      }
      controls.minDistance = preset === "free" ? 5.5 : preset === "top" ? 7 : 1.1;
      controls.maxDistance = preset === "top" ? 42 : 34;
      controls.minPolarAngle = preset === "top" ? 0.05 : 0.18;
      controls.maxPolarAngle = 1.46;
      controls.minAzimuthAngle = preset === "free" ? -1.5 : -2.7;
      controls.maxAzimuthAngle = preset === "free" ? 1.5 : 2.7;
      controls.enablePan = preset === "free" || preset === "top";
    };
    const startCamTransition = (preset: CameraPreset) => {
      const pose = presetPose(preset);
      camAnim = {
        start: performance.now(),
        fromPos: camera.position.clone(), toPos: pose.pos,
        fromTgt: controls.target.clone(), toTgt: pose.target,
        preset,
      };
      currentPreset = preset;
      povLook.yaw = 0; povLook.pitch = 0;
      controls.enabled = false;
    };
    cameraApi.current = {
      reset: () => { resetRequested = true; },
    };

    const refs = buildScene(scene, tablesRef.current, character, { tierIndex, tierName, customerMode, visual, roam, roamState, uniformTheme, vipTier, vipThemeId, vipThemeName, vipServerStyle, vipServerColor, vipLight, lotterySellerAllowed });
    syncCustomers(scene, refs, tablesRef.current, visual);

    const resize = () => {
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      // điện thoại dọc: lùi camera ra để thấy hết quán
      camera.fov = camera.aspect < 0.8 ? 58 : camera.aspect < 1.2 ? 52 : 46;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // phân biệt bấm chọn bàn với kéo xoay camera
    const raycaster = new THREE.Raycaster();
    let downPos: { x: number; y: number; t: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY, t: performance.now() };
      roamDrag = { x: e.clientX, y: e.clientY };
      if (currentPreset === "pov" && !camAnim) {
        povLook.dragging = true;
        povLook.lastX = e.clientX;
        povLook.lastY = e.clientY;
      }
    };
    const roamKeys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      roamKeys.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => roamKeys.delete(e.key.toLowerCase());
    const onWheel = (e: WheelEvent) => {
      const st = roamRef.current.state;
      if (!roamRef.current.roam || !st) return;
      st.camDist = THREE.MathUtils.clamp(st.camDist + e.deltaY * 0.01, 3.2, 11);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: true });
    let roamDrag: { x: number; y: number } | null = null;
    const onPointerMove = (e: PointerEvent) => {
      const st = roamRef.current.state;
      if (roamRef.current.roam && st && roamDrag && e.buttons > 0) {
        st.camYaw -= (e.clientX - roamDrag.x) * 0.005;
        st.camPitch = THREE.MathUtils.clamp(st.camPitch + (e.clientY - roamDrag.y) * 0.004, 0.08, 1.15);
        roamDrag = { x: e.clientX, y: e.clientY };
        return;
      }
      if (!povLook.dragging || currentPreset !== "pov") return;
      povLook.yaw = THREE.MathUtils.clamp(povLook.yaw - (e.clientX - povLook.lastX) * 0.0042, -1.2, 1.2);
      povLook.pitch = THREE.MathUtils.clamp(povLook.pitch - (e.clientY - povLook.lastY) * 0.0035, -0.5, 0.55);
      povLook.lastX = e.clientX;
      povLook.lastY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      povLook.dragging = false;
      roamDrag = null;
      if (!downPos) return;
      const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      const dt = performance.now() - downPos.t;
      downPos = null;
      if (moved > 7 || dt > 450 || e.button === 2) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      // NPC được bấm trực tiếp (cô Tư bán vé số, cô Sáu, chú Ba...): gắn id lên mọi mesh con
      refs.npcs.forEach((group, id) => {
        group.traverse((obj) => { obj.userData.npcId = id; });
      });
      const targets: THREE.Object3D[] = [
        ...refs.npcs.values(),
        ...refs.tableGroups.values(),
        ...refs.customerGroups.values(),
      ];
      const hits = raycaster.intersectObjects(targets, true);
      const hit = hits[0];
      if (hit && typeof hit.object.userData.npcId === "string" && npcClickRef.current) {
        npcClickRef.current(hit.object.userData.npcId as string);
      } else if (hit && typeof hit.object.userData.tableId === "number") {
        clickRef.current(hit.object.userData.tableId as number);
      }
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const clock = new THREE.Clock();
    const anchor = new THREE.Vector3();
    let lastNow = performance.now();
    let lastTrafficNow = performance.now();
    let lastCustomerSync = -1;
    let raf = 0;
    let disposed = false;
    const animate = () => {
      if (disposed) return;
      raf = requestAnimationFrame(animate);
      try {
        const t = clock.getElapsedTime();
        // ---- đi dạo thế giới mở: di chuyển, va chạm, camera bám, tương tác ----
        const roamNow = roamRef.current;
        if (roamNow.roam && roamNow.state && refs.hero) {
          const st = roamNow.state;
          const frameDt = Math.min(0.05, Math.max(0.001, (performance.now() - lastNow) / 1000));
          let ix = st.moveX;
          let iz = st.moveZ;
          if (roamKeys.has("w") || roamKeys.has("arrowup")) iz += 1;
          if (roamKeys.has("s") || roamKeys.has("arrowdown")) iz -= 1;
          if (roamKeys.has("a") || roamKeys.has("arrowleft")) ix -= 1;
          if (roamKeys.has("d") || roamKeys.has("arrowright")) ix += 1;
          const running = st.run || roamKeys.has("shift");
          const vx = VIP_ROOM_POS[0];
          const obstacles: Array<[number, number, number]> = vipTier
            ? [
                [vx - 0.6, -1.55, 1.55], // sofa dài
                [vx - 3.35, -0.1, 1.05], // sofa L
                [vx - 0.6, -0.15, 1.02], // bàn VIP
                [vx + 4.95, 0.9, 0.95], // minibar
                [vx - 2.3, 1.4, 0.62], [vx + 1.15, 1.4, 0.62], // ghế bành
                [vx - 4.75, 2.75, 0.45], // đèn vòng góc chụp ảnh
                [vx + 1.85, -1.05, 0.35], // giá mic
              ]
            : [
                ...tablePosFor(visual).slice(0, tablesRef.current.length).map(([x, z]): [number, number, number] => [x, z, 0.78]),
                [5.7, 0.9, 0.95], [6.6, 2.6, 0.75], [-6.5, -2.6, 0.7], [7.6, 4.1, 0.8],
                [-7.2, 0.6, 0.55], [5.55, -0.15, 0.5],
              ];
          if (!st.riding && !vipTier) obstacles.push([st.bikeX, st.bikeZ, 0.75]);
          refs.npcs.forEach((g) => obstacles.push([g.position.x, g.position.z, 0.42]));
          const cityCfg = getCitySettings();
          const cityRegion = cityCfg.regionStyle === "auto"
            ? (visual?.regionId ?? "nam") : cityCfg.regionStyle;
          const collide = (x: number, z: number): [number, number] => {
            let cx = x;
            let cz = z;
            if (vipTier) {
              // đi lại trong phòng VIP: kẹp trong 4 bức tường + tránh nội thất
              cx = THREE.MathUtils.clamp(cx, vx - 4.95, vx + 4.55);
              cz = THREE.MathUtils.clamp(cz, -3.65, 3.65);
              for (const [ox, oz, r] of obstacles) {
                const dx = cx - ox;
                const dz = cz - oz;
                const d = Math.hypot(dx, dz);
                if (d < r && d > 0.0001) {
                  cx = ox + (dx / d) * r;
                  cz = oz + (dz / d) * r;
                }
              }
              cx = THREE.MathUtils.clamp(cx, vx - 4.95, vx + 4.55);
              cz = THREE.MathUtils.clamp(cz, -3.65, 3.65);
              return [cx, cz];
            }
            const distCenter = Math.hypot(cx, cz);
            st.atBoundary = distCenter > CITY_RADIUS - 6;
            if (distCenter > CITY_RADIUS - 2.5) {
              const k = (CITY_RADIUS - 2.5) / distCenter;
              cx *= k; cz *= k;
            }
            // mặt tiền quán + nhà sinh ra + xe đang chạy
            if (Math.abs(cx) < 13 && cz < -3.35 && cz > -14) cz = -3.35;
            // mặt tiền tạp hoá đối diện (đứng trước quầy, không xuyên vào kệ)
            if (cx > -3.5 && cx < 3.5 && cz > 13.15 && cz < 17.8) {
              cz = cz - 13.15 < 17.8 - cz ? 13.15 : 17.8;
            }
            [cx, cz] = collideCity(cityCfg.seed, cityRegion, visual?.backdrop ?? "city",
              cityCfg.density, cx, cz, st.riding ? 0.85 : 0.42);
            for (const v of refs.traffic) {
              const dx = cx - v.group.position.x;
              const dz = cz - v.group.position.z;
              const d = Math.hypot(dx, dz);
              const rr = v.length / 2 + 0.55;
              if (d < rr && d > 0.001 && Math.abs(dx) < rr && Math.abs(dz) < 1.15) {
                cz = v.group.position.z + Math.sign(dz || 1) * 1.15;
              }
            }
            for (const [ox, oz, r] of obstacles) {
              const dx = cx - ox;
              const dz = cz - oz;
              const d = Math.hypot(dx, dz);
              if (d < r && d > 0.0001) {
                cx = ox + (dx / d) * r;
                cz = oz + (dz / d) * r;
              }
            }
            return [cx, cz];
          };
          if (st.riding && !vipTier) {
            st.bikeHeading -= ix * frameDt * 1.7 * (iz < 0 ? -1 : 1);
            const speed = iz * (running ? 9.5 : 6.2);
            const nx = st.bikeX + Math.sin(st.bikeHeading) * speed * frameDt;
            const nz = st.bikeZ + Math.cos(st.bikeHeading) * speed * frameDt;
            const [cx, cz] = collide(nx, nz);
            st.bikeX = cx; st.bikeZ = cz;
            st.x = cx; st.z = cz; st.heading = st.bikeHeading;
          } else if (Math.hypot(ix, iz) > 0.08) {
            const len = Math.min(1, Math.hypot(ix, iz));
            const nx2 = ix / (Math.hypot(ix, iz) || 1);
            const nz2 = iz / (Math.hypot(ix, iz) || 1);
            const fx = -Math.sin(st.camYaw);
            const fz = -Math.cos(st.camYaw);
            const rx = Math.cos(st.camYaw);
            const rz = -Math.sin(st.camYaw);
            const wx = fx * nz2 + rx * nx2;
            const wz = fz * nz2 + rz * nx2;
            const speed = (running ? 4.4 : 2.25) * len;
            const [cx, cz] = collide(st.x + wx * speed * frameDt, st.z + wz * speed * frameDt);
            st.x = cx; st.z = cz;
            const targetHeading = Math.atan2(wx, wz);
            let diff = targetHeading - st.heading;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            st.heading += diff * Math.min(1, frameDt * 10);
          }
          const moving = Math.hypot(ix, iz) > 0.08;
          refs.hero.visible = !st.riding;
          refs.hero.position.set(st.x, 0, st.z);
          refs.hero.rotation.y = st.heading;
          refs.hero.rotation.x = 0;
          if (moving && !st.riding) {
            const stepped = animateWalk(refs.hero, frameDt, running ? 4.4 : 2.25, { run: running });
            if (stepped) {
              const onRoad = (st.z > 5.2 && st.z < 12.2) || (st.x > 10.5 && st.x < 17.5);
              footstep(vipTier ? "carpet" : onRoad ? "road" : st.z > 12.2 ? "pavement" : "tile");
            }
          } else if (!st.riding) {
            animateIdle(refs.hero, t, frameDt);
          }
          if (refs.parkedBike) {
            refs.parkedBike.position.set(st.bikeX, st.riding ? -0.02 : 0, st.bikeZ);
            refs.parkedBike.rotation.y = st.bikeHeading - Math.PI / 2;
            refs.parkedBike.rotation.z = st.riding ? 0 : 0.045;
          }
          if (refs.bikeRider) {
            refs.bikeRider.visible = st.riding;
            refs.bikeRider.position.set(
              st.bikeX - Math.sin(st.bikeHeading) * 0.12, 0.4,
              st.bikeZ - Math.cos(st.bikeHeading) * 0.12,
            );
            refs.bikeRider.rotation.y = st.bikeHeading;
          }
          // điểm tương tác gần nhất
          const targets: Array<[string, number, number, number]> = vipTier
            ? [
                ["viptable", vx - 0.6, 0.55, 1.7],
                ["vipkaraoke", vx + 2.35, -1.4, 1.9],
                ["vipminibar", vx + 4.2, 0.9, 1.5],
                ["vipphoto", vx - 4.3, 2.5, 1.5],
                ["vipdoor", vx + 3.6, 3.3, 1.4],
              ]
            : [
            ["table", 0, -0.55, 1.65],
            ["door", 0, -3.1, 1.8],
            ["chuba", 5.55, -0.15, 1.9],
            ["counter", 4.65, 0.25, 1.7],
            ["taphoa", 0, 12.7, 2.6],
            ["bike", st.bikeX, st.bikeZ, 1.9],
              ];
          refs.npcs.forEach((g, id) => {
            if (vipTier && id !== "vipserver" && id !== "buddy") return;
            if (id !== "chuba") targets.push([id, g.position.x, g.position.z, 1.65]);
          });
          let best: string | null = st.riding ? "bike" : null;
          let bestDist = Infinity;
          if (!st.riding) {
            for (const [id, tx, tz, radius] of targets) {
              const d = Math.hypot(st.x - tx, st.z - tz);
              if (d < radius && d < bestDist) { best = id; bestDist = d; }
            }
          }
          st.targetId = best;
          // cột mốc mục tiêu
          if (refs.objectiveMarker) {
            const op = st.waypoint ? [st.waypoint.x, st.waypoint.z] as [number, number] : roamNow.objectivePos;
            refs.objectiveMarker.visible = !!op;
            if (op) {
              refs.objectiveMarker.position.set(op[0], Math.sin(t * 3) * 0.08, op[1]);
              refs.objectiveMarker.rotation.y = t * 1.6;
            }
          }
          // camera bám sau nhân vật (trong VIP: gần hơn + kẹp trong phòng)
          const camDist = vipTier ? Math.min(st.camDist, 4.6) : st.camDist;
          const camTargetPos = new THREE.Vector3(
            st.x + Math.sin(st.camYaw) * Math.cos(st.camPitch) * camDist,
            1.35 + Math.sin(st.camPitch) * camDist,
            st.z + Math.cos(st.camYaw) * Math.cos(st.camPitch) * camDist,
          );
          if (vipTier) {
            camTargetPos.x = THREE.MathUtils.clamp(camTargetPos.x, vx - 5.0, vx + 5.0);
            camTargetPos.y = THREE.MathUtils.clamp(camTargetPos.y, 0.55, 3.3);
            camTargetPos.z = THREE.MathUtils.clamp(camTargetPos.z, -3.75, 3.85);
          }
          camera.position.lerp(camTargetPos, Math.min(1, frameDt * 5.5));
          controls.target.set(st.x, 1.3, st.z);
          camera.lookAt(st.x, 1.3, st.z);
          controls.enabled = false;
        }
        // chuyển góc camera mượt / POV nhìn quanh / orbit tự do
        if (roamNow.roam) {
          // camera đã xử lý ở khối đi dạo
        } else if (resetRequested) {
          resetRequested = false;
          startCamTransition(currentPreset);
        } else if (cameraPresetRef.current !== currentPreset) {
          startCamTransition(cameraPresetRef.current);
        }
        if (camAnim) {
          const raw = Math.min(1, (performance.now() - camAnim.start) / 1150);
          const e = raw * raw * (3 - 2 * raw);
          camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, e);
          controls.target.lerpVectors(camAnim.fromTgt, camAnim.toTgt, e);
          camera.lookAt(controls.target);
          if (raw >= 1) {
            applyPresetConstraints(camAnim.preset);
            camAnim = null;
            if (currentPreset !== "pov") controls.update();
          }
        } else if (currentPreset === "pov") {
          const pose = presetPose("pov");
          camera.position.copy(pose.pos);
          camera.position.y += Math.sin(t * 1.6) * 0.008;
          const base = pose.target.clone().sub(pose.pos);
          const baseYaw = Math.atan2(base.x, base.z);
          const basePitch = Math.asin(base.y / base.length());
          const yaw = baseYaw + povLook.yaw;
          const pitch = basePitch + povLook.pitch;
          const dir = new THREE.Vector3(
            Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch),
          );
          camera.lookAt(pose.pos.clone().add(dir.multiplyScalar(6)));
        } else {
          if (vipTier) {
            // Kẹp mục tiêu + camera TRONG phòng VIP (trước đây kẹp theo khu quán
            // x[-14,22] nên phòng ở x=-42 bị kéo khỏi khung hình — không thấy nội thất).
            controls.target.x = THREE.MathUtils.clamp(controls.target.x, VIP_ROOM_POS[0] - 4.6, VIP_ROOM_POS[0] + 4.6);
            controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.25, 3.1);
            controls.target.z = THREE.MathUtils.clamp(controls.target.z, -3.7, 3.7);
          } else if (currentPreset === "free") {
            controls.target.x = THREE.MathUtils.clamp(controls.target.x, -14, 22);
            controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.3, 6);
            controls.target.z = THREE.MathUtils.clamp(controls.target.z, -8, 18);
          }
          controls.update();
          if (vipTier && !roamNow.roam) {
            camera.position.x = THREE.MathUtils.clamp(camera.position.x, VIP_ROOM_POS[0] - 5.05, VIP_ROOM_POS[0] + 5.05);
            camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.45, 3.35);
            camera.position.z = THREE.MathUtils.clamp(camera.position.z, -3.8, 3.85);
          }
        }

        // khói bếp than bay lên
        for (const sprite of refs.smoke) {
          const phase = ((t * 0.14 + (sprite.userData.phase as number)) % 1);
          sprite.position.set(
            5.7 + Math.sin(phase * 9 + (sprite.userData.phase as number) * 20) * 0.16 - phase * 0.5,
            0.95 + phase * 2.1,
            0.9 + phase * 0.35,
          );
          const s = 0.35 + phase * 1.15;
          sprite.scale.set(s, s, 1);
          (sprite.material as THREE.SpriteMaterial).opacity = 0.34 * (1 - phase) * Math.min(1, phase * 6);
        }
        refs.ember.emissiveIntensity = 1.45 + Math.sin(t * 7.3) * 0.3 + Math.sin(t * 13.7) * 0.18;
        refs.bulbs.forEach((b, i) => {
          b.emissiveIntensity = 2.3 + Math.sin(t * 2.1 + i * 1.7) * 0.22;
        });
        const blades = refs.fan?.userData.blades as THREE.Group | undefined;
        if (blades) blades.rotation.z = t * 14;
        refs.customerGroups.forEach((group, id) => {
          group.position.y = Math.sin(t * 1.8 + id * 1.3) * 0.012;
        });

        // ---- đèn giao thông + xe tuân thủ đèn/xếp hàng + người đi bộ + streaming thành phố ----
        {
          const trafficDt = Math.min(0.05, (performance.now() - lastTrafficNow) / 1000);
          lastTrafficNow = performance.now();
          const phase = lightPhase(t);
          for (const lamp of refs.lightLamps) {
            const active = phase[lamp.axis] === lamp.color;
            lamp.mat.emissiveIntensity = active ? 3.4 : 0.07;
          }
          for (const ped of refs.pedLamps) {
            const walk = phase[ped.axis] === "green";
            ped.walk.emissiveIntensity = walk ? 3 : 0.08;
            ped.stop.emissiveIntensity = walk ? 0.08 : 3;
          }
          if (refs.countdown && refs.countdown.last !== phase.remain) {
            refs.countdown.last = phase.remain;
            const g = refs.countdown.canvas.getContext("2d");
            if (g) {
              g.clearRect(0, 0, 128, 128);
              g.fillStyle = "rgba(10,12,16,0.88)";
              g.beginPath(); g.roundRect(8, 8, 112, 112, 18); g.fill();
              g.fillStyle = phase.EW === "green" || phase.NS === "green" ? "#2ee66b" : "#ff5a4a";
              g.font = "900 72px 'Be Vietnam Pro', sans-serif";
              g.textAlign = "center"; g.textBaseline = "middle";
              g.fillText(String(phase.remain), 64, 68);
              refs.countdown.tex.needsUpdate = true;
            }
          }
          // xe: phanh trước vạch dừng khi đèn đỏ/vàng, giữ khoảng cách xe trước cùng làn
          for (const v of refs.traffic) {
            let target = v.cruise;
            const light = phase[v.route.axis];
            const toStop = v.route.stopDist - v.dist;
            if (light !== "green" && toStop > -0.5 && toStop < 16) {
              target = Math.min(target, Math.max(0, (toStop - v.length / 2 - 0.35) * 0.62));
            }
            if (v.route.turnStart > 0 && v.dist > v.route.turnStart - 5 && v.dist < v.route.turnEnd) {
              target = Math.min(target, v.cruise * 0.52);
            }
            // tình huống giao thông quanh quán: xe gần hiện trường đi chậm lại
            const sev = streetEventRef.current;
            if (sev && sev.animation === "traffic" && !sev.resolved) {
              const [evx, evz] = STREET_EVENT_POS[sev.locationId];
              const dEv = Math.hypot(v.group.position.x - evx, v.group.position.z - evz);
              if (dEv < 10) target = Math.min(target, v.cruise * 0.22);
            }
            for (const other of refs.traffic) {
              if (other === v || other.route.laneKey !== v.route.laneKey) continue;
              const gap = other.dist - v.dist;
              if (gap > 0 && gap < v.length + other.length + 2.6) {
                target = Math.min(target, Math.max(0, (gap - v.length - other.length / 2 - 0.7) * 0.8));
              }
            }
            const accel = target > v.speed ? 2.4 : 5.2;
            const prevSpeed = v.speed;
            v.speed += THREE.MathUtils.clamp(target - v.speed, -accel * trafficDt, accel * trafficDt);
            if (v.speed < 0.02 && target < 0.05) v.speed = 0;
            v.dist += v.speed * trafficDt;
            if (v.dist > v.route.total + 4) refs.respawnVehicle?.(v);
            const { pos, heading } = routePos(v.route, Math.max(0, v.dist));
            v.group.position.set(pos.x, -0.1, pos.z);
            v.group.rotation.y = heading - Math.PI / 2;
            const braking = v.speed < prevSpeed - 0.015 || (v.speed === 0 && light !== "green" && toStop < 8);
            for (const m of v.brakeMats) m.emissiveIntensity = braking ? 4.2 : 1.5;
            const signaling = v.route.turnStart > 0
              && v.dist > v.route.turnStart - 7 && v.dist < v.route.turnEnd + 1;
            const blink = signaling && Math.sin(t * 9) > 0;
            for (const m of v.indicatorMats) m.emissiveIntensity = blink ? 3.6 : 0.12;
          }
          // người đi bộ qua zebra: chờ đèn xanh của hướng song song
          for (const ped of refs.pedestrians) {
            if (ped.mode === "cross") {
              const canWalk = phase[ped.axis] === "green";
              if (ped.state === "wait" && canWalk) ped.state = "walk";
              if (ped.state === "walk") {
                ped.t += trafficDt * ped.speed * (canWalk ? 1 : 1.7);
                if (ped.t >= 1) {
                  ped.t = 0;
                  ped.state = "wait";
                  const tmp = ped.from.clone();
                  ped.from.copy(ped.to);
                  ped.to.copy(tmp);
                }
              }
            } else {
              ped.t += trafficDt * ped.speed;
              if (ped.t >= 1) {
                ped.t = 0;
                const tmp = ped.from.clone();
                ped.from.copy(ped.to);
                ped.to.copy(tmp);
              }
            }
            const px = ped.from.x + (ped.to.x - ped.from.x) * ped.t;
            const pz = ped.from.z + (ped.to.z - ped.from.z) * ped.t;
            const walking = ped.state === "walk";
            ped.group.position.set(px, 0, pz);
            if (walking) {
              ped.group.rotation.y = Math.atan2(ped.to.x - ped.from.x, ped.to.z - ped.from.z);
              animateWalk(ped.group, trafficDt, 1.25);
            } else {
              animateIdle(ped.group, t + ped.phase, trafficDt);
            }
          }
          // cây đung đưa nhẹ + biển hiệu nhấp nháy rất nhẹ
          refs.treeTops.forEach((top, i) => {
            top.rotation.z = Math.sin(t * 0.9 + i * 1.3) * 0.018;
            top.rotation.x = Math.cos(t * 0.7 + i) * 0.012;
          });
          // streaming chunk quanh người chơi (roam) hoặc quán
          const focus = roamNow.roam && roamNow.state
            ? [roamNow.state.x, roamNow.state.z] as const
            : [0, 0] as const;
          if (!vipTier) refs.updateCityChunks?.(focus[0], focus[1]);
        }

        // đồng bộ khách theo trạng thái game (throttle 5 lần/giây cho nhẹ máy)
        if (t - lastCustomerSync > 0.2) {
          lastCustomerSync = t;
          syncCustomers(scene, refs, tablesRef.current, visual);
        }

        // món đã gọi đặt trên bàn người chơi + khói bốc
        const playerIdx = tablesRef.current.findIndex((tb) => tb.id === servedRef.current.tableId);
        syncServedDishes(scene, refs, servedRef.current.dishes, playerIdx, !!vipTier, visual);
        for (const wisp of refs.steam) {
          const phase = (t * 0.45 + wisp.phase) % 1;
          wisp.sprite.position.set(
            wisp.base.x + Math.sin(phase * 7 + wisp.phase * 20) * 0.035,
            wisp.base.y + phase * 0.42,
            wisp.base.z,
          );
          const s = 0.13 + phase * 0.2;
          wisp.sprite.scale.set(s, s, 1);
          (wisp.sprite.material as THREE.SpriteMaterial).opacity =
            0.5 * (1 - phase) * Math.min(1, phase * 5);
        }

        // ---- di chuyển & giao lưu: NPC bước lại gần, quay mặt vào nhau ----
        const nowMs = performance.now();
        const dt = Math.min(0.05, (nowMs - lastNow) / 1000);
        lastNow = nowMs;
        const [ptx, ptz] = playerIdx >= 0 ? (tablePosFor(visual)[playerIdx] ?? [0, -1.3]) : [0, -1.3];
        const playerSeat = new THREE.Vector3(ptx, 0, ptz - 0.82);
        const talkSpot = new THREE.Vector3(ptx + 0.85, 0, ptz - 0.25);
        const serve = servingRef.current;
        const turnToward = (group: THREE.Group, angle: number) => {
          let diff = angle - group.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          group.rotation.y += diff * Math.min(1, dt * 7);
        };
        const walkTo = (
          group: THREE.Group, target: THREE.Vector3, face: THREE.Vector3 | null, homeRot?: number,
          opts: { tray?: boolean; elderly?: boolean; audible?: boolean; sway?: boolean; behavior?: AmbientBehavior } = {},
        ) => {
          const dx = target.x - group.position.x;
          const dz = target.z - group.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.04) {
            const speed = opts.elderly ? 1.05 : opts.tray ? 1.45 : 1.75;
            const step = Math.min(dist, dt * speed);
            group.position.x += (dx / dist) * step;
            group.position.z += (dz / dist) * step;
            group.position.y = 0;
            turnToward(group, Math.atan2(dx, dz));
            const stepped = animateWalk(group, dt, speed, opts);
            if (stepped && opts.audible) {
              footstep(group.position.x < -30 ? "carpet" : group.position.z > 5.2 ? "road" : "tile");
            }
          } else {
            group.position.y = 0;
            if (face) turnToward(group, Math.atan2(face.x - group.position.x, face.z - group.position.z));
            else if (homeRot !== undefined) turnToward(group, homeRot);
            animateIdle(group, t, dt, { sway: opts.sway, behavior: opts.behavior });
          }
          return dist;
        };

        // Linh: nghe gọi món cạnh bàn -> vào bếp -> bưng khay ra -> về chỗ chờ
        // (trong phòng VIP, nhân viên riêng bưng món thay Linh)
        if (refs.server) refs.server.visible = !vipTier;
        if (refs.server && refs.serverTray && !vipTier) {
          const server = refs.server;
          const home = server.userData.home as THREE.Vector3;
          const homeRot = server.userData.homeRot as number;
          const talkingToLinh = serve.talkNpcId === "linh";
          if (talkingToLinh && roamNow.roam && roamNow.state) {
            refs.serverTray.visible = false;
            const st = roamNow.state;
            const dx = server.position.x - st.x;
            const dz = server.position.z - st.z;
            const d = Math.hypot(dx, dz) || 1;
            walkTo(server, new THREE.Vector3(st.x + (dx / d) * 1.0, 0, st.z + (dz / d) * 1.0),
              new THREE.Vector3(st.x, 0, st.z));
          } else
          if (serve.at === "serving" && !talkingToLinh) {
            if (!refs.serverTray.visible) {
              refs.serverTray.visible = true;
              for (let i = refs.serverTray.children.length - 1; i >= 1; i--) {
                const child = refs.serverTray.children[i];
                if (child) refs.serverTray.remove(child);
              }
              serve.dishIds.slice(0, 6).forEach((dishId, i) => {
                const model = buildDishModel(dishId);
                const col = i % 3;
                const row = Math.floor(i / 3);
                model.position.set((col - 1) * 0.19, 0.012, (row - 0.5) * 0.2);
                model.scale.setScalar(0.62);
                refs.serverTray?.add(model);
              });
            }
            walkTo(server, new THREE.Vector3(ptx + 1.0, 0, ptz + 0.55), playerSeat, undefined, { tray: true, audible: true });
          } else {
            refs.serverTray.visible = false;
            if (talkingToLinh || serve.at === "player") {
              walkTo(server, talkSpot, playerSeat);
            } else if (serve.at === "kitchen") {
              walkTo(server, new THREE.Vector3(4.65, 0, 0.25), new THREE.Vector3(5.7, 0, 0.9));
            } else {
              walkTo(server, home, null, homeRot);
            }
          }
        }

        // NPC giao lưu bước tới gần bàn; hết chuyện thì quay về chỗ cũ
        refs.npcs.forEach((group, id) => {
          if (id === "linh") return; // Linh đi theo serverAt ở trên
          const home = group.userData.home as THREE.Vector3;
          const homeRot = group.userData.homeRot as number;
          if (serve.talkNpcId === id && roamNow.roam && roamNow.state) {
            const st = roamNow.state;
            const dx = group.position.x - st.x;
            const dz = group.position.z - st.z;
            const d = Math.hypot(dx, dz) || 1;
            walkTo(group, new THREE.Vector3(st.x + (dx / d) * 1.0, 0, st.z + (dz / d) * 1.0),
              new THREE.Vector3(st.x, 0, st.z));
          } else if (id === "vipserver" && vipTier) {
            // nhân viên VIP riêng: bước tới cạnh sofa khi được gọi/đang nói, cúi chào lịch sự
            const called = serve.speech?.npcId === "vipserver" || serve.talkNpcId === "vipserver"
              || serve.at === "serving" || serve.at === "player";
            if (called) {
              const dist = walkTo(group,
                new THREE.Vector3(VIP_ROOM_POS[0] + 0.95, 0, -0.85),
                new THREE.Vector3(VIP_ROOM_POS[0] - 0.6, 0.9, -1.5),
                undefined, { tray: true, audible: true });
              if (dist <= 0.06) {
                const rig = group.userData.rig as PersonRig | undefined;
                if (rig) rig.torso.rotation.x = 0.16 + Math.sin(t * 1.8) * 0.03; // cúi chào nhẹ
              }
            } else {
              walkTo(group, home, null, homeRot, { tray: true });
            }
          } else if (serve.talkNpcId === id) {
            walkTo(group, talkSpot, playerSeat, undefined, {
              elderly: id === "chuba" || id === "regular" || id === "veso",
              audible: id === "veso",
            });
          } else if (id === "veso") {
            // Cô Tư bán vé số đi vòng: vỉa hè quán -> qua vạch -> tạp hoá -> cửa quán/VIP,
            // dừng lại chào khách ở mỗi điểm, bước chân luân phiên như người thật.
            const route: Array<[number, number]> = lotteryAllowedRef.current
              ? [
                  [-4.6, 4.4], [0.6, 4.4], [1.8, 3.2], [0.6, 4.4], [0.6, 11.9], [3.6, 12.3],
                  [0.6, 11.9], [0.6, 4.4], [4.6, 4.4], [4.6, 1.6], [1.8, 3.2],
                ]
              : [
                  [-4.6, 4.4], [0.6, 4.4], [0.6, 11.9], [3.6, 12.3],
                  [0.6, 11.9], [-4.6, 4.4], [-7.5, 5.2],
                ];
            const idx = (group.userData.routeIdx as number) ?? 0;
            const pauseUntil = (group.userData.pauseUntil as number) ?? 0;
            const spot = route[idx % route.length] ?? route[0]!;
            if (nowMs < pauseUntil) {
              // đứng chào khách, quay mặt về phía bàn quán, quạt vé đung đưa nhẹ
              turnToward(group, Math.atan2(0 - group.position.x, -1 - group.position.z));
              animateIdle(group, t, dt, { behavior: "rao" });
            } else {
              const dist = walkTo(group, new THREE.Vector3(spot[0], 0, spot[1]), null, undefined,
                { elderly: true });
              if (dist <= 0.08) {
                group.userData.routeIdx = idx + 1;
                group.userData.pauseUntil = nowMs + 3800;
              }
            }
          } else {
            walkTo(group, home, null, homeRot, {
              elderly: id === "chuba" || id === "regular",
              sway: id === "buddy" && karaokeRef.current,
              tray: id === "vipserver",
              behavior: id === "chuba" ? "grill"
                : id === "taphoa" ? "shop"
                : id === "regular" ? "talk"
                : undefined,
            });
          }
        });

        // khách ngồi bàn: ăn/uống/nói chuyện/cười, thỉnh thoảng cả bàn cùng DÔ
        for (const [tableId, group] of refs.customerGroups.entries()) {
          const greeted = serve.talkNpcId === `guest-table-${tableId}`;
          const people = group.children.filter(
            (c) => (c as THREE.Group).userData?.rig) as THREE.Group[];
          if (!people.length) continue;
          let toastUntil = (group.userData.toastUntil as number) ?? 0;
          let nextToast = (group.userData.nextToast as number) ?? 0;
          if (!nextToast) {
            nextToast = nowMs + 4000 + Math.random() * 9000;
            group.userData.nextToast = nextToast;
          }
          if (nowMs > nextToast && people.length > 1) {
            toastUntil = nowMs + 1700;
            group.userData.toastUntil = toastUntil;
            group.userData.nextToast = nowMs + 10000 + Math.random() * 12000;
          }
          const toasting = nowMs < toastUntil;
          people.forEach((person, pi) => {
            const mate = people[1 - pi];
            let lookYaw: number | undefined;
            if (mate && !toasting) {
              const worldYaw = Math.atan2(
                mate.position.x - person.position.x,
                mate.position.z - person.position.z,
              );
              let diff = worldYaw - person.rotation.y;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              lookYaw = Math.max(-0.8, Math.min(0.8, diff)) * 0.75;
            }
            if (greeted && refs.hero) {
              const worldYaw = Math.atan2(
                refs.hero.position.x - person.position.x,
                refs.hero.position.z - person.position.z,
              );
              let diff = worldYaw - person.rotation.y;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              lookYaw = Math.max(-0.9, Math.min(0.9, diff)) * 0.85;
            }
            animateIdle(person, t, dt, {
              toast: toasting, lookYaw,
              behavior: greeted ? "talk" : undefined,
            });
          });
        }

        // nhân viên phụ: đi tuần giữa các khu, dừng chào khách/lau bàn rồi đi tiếp
        for (const staff of refs.staffExtras) {
          const spot = staff.spots[staff.idx % staff.spots.length] ?? staff.spots[0]!;
          if (nowMs < staff.pauseUntil) {
            animateIdle(staff.group, t, dt, {
              behavior: staff.idx % 3 === 0 ? "talk" : staff.idx % 3 === 1 ? "look" : "hip",
            });
          } else {
            const dist = walkTo(staff.group, new THREE.Vector3(spot[0], 0, spot[1]), null,
              undefined, { tray: staff.idx % 2 === 0 });
            if (dist <= 0.1) {
              staff.idx += 1;
              staff.pauseUntil = nowMs + 2600 + Math.random() * 3200;
            }
          }
        }

        // vị trí cô Tư cho minimap/objective + bảng tên nhấp nhô nhẹ
        const coTu = refs.npcs.get("veso");
        if (coTu) {
          if (roamState) { roamState.coTuX = coTu.position.x; roamState.coTuZ = coTu.position.z; }
          const plate = coTu.getObjectByName("coTuNameplate");
          if (plate) plate.position.y = 2.18 + Math.sin(t * 2.2) * 0.045;
        }

        // người chơi quay mặt về phía người đang nói chuyện / phục vụ mình
        if (refs.hero && customerMode && !roamNow.roam) {
          const partnerId = serve.talkNpcId ?? (serve.at === "player" || serve.at === "serving" ? "linh" : null);
          const partner = partnerId
            ? refs.npcs.get(partnerId)
              ?? (partnerId.startsWith("guest-table-")
                ? refs.customerGroups.get(Number(partnerId.slice("guest-table-".length)))
                : undefined)
            : undefined;
          if (partner) {
            turnToward(refs.hero, Math.atan2(
              partner.position.x - refs.hero.position.x,
              partner.position.z - refs.hero.position.z,
            ));
          } else {
            turnToward(refs.hero, 0);
          }
        }


        // cửa phòng VIP mở vào trong khi khách bước vào, rồi khép hờ giữ riêng tư
        if (refs.vipDoor) {
          const doorTarget = t < 0.35 ? 0 : t < 3.2 ? 1.62 : 0.22;
          refs.vipDoor.rotation.y += (doorTarget - refs.vipDoor.rotation.y) * Math.min(1, dt * 2.6);
        }

        // ---- loa kẹo kéo karaoke: kéo ra cạnh bàn, LED/sóng âm/nốt nhạc theo nhịp ----
        if (refs.karaokeSpeaker) {
          const sp = refs.karaokeSpeaker;
          const on = karaokeRef.current;
          const target = on
            ? (vipTier
              ? new THREE.Vector3(VIP_ROOM_POS[0] + 2.35, 0, -0.55)
              : new THREE.Vector3(-1.78, 0, -0.42))
            : new THREE.Vector3(6.35, 0, -2.95);
          const distSp = sp.position.distanceTo(target);
          sp.position.lerp(target, Math.min(1, dt * 2.2));
          sp.visible = on || !customerMode || distSp > 0.05;
          const targetRot = on ? (vipTier ? -0.65 : 0.42) : -0.5;
          let rd = targetRot - sp.rotation.y;
          while (rd > Math.PI) rd -= Math.PI * 2;
          while (rd < -Math.PI) rd += Math.PI * 2;
          sp.rotation.y += rd * Math.min(1, dt * 2.2);
          const beat = on ? 0.5 + 0.5 * Math.sin(t * 7.2) : 0;
          sp.position.y = on ? Math.abs(Math.sin(t * 7.2)) * 0.012 : 0;
          sp.rotation.z = on ? Math.sin(t * 14.4) * 0.006 : 0;
          const ledColors = ["#2ee6c8", "#ff7ac0", "#ffd93c", "#3ea6ff", "#3ecf6e"];
          refs.karaokeLedMats.forEach((m, i) => {
            m.emissiveIntensity = on ? 1.1 + beat * 1.8 : 0.22;
            if (on && i === 0) m.emissive.set(ledColors[Math.floor(t * 1.6) % ledColors.length] ?? "#2ee6c8");
          });
          refs.karaokeWaves.forEach((wave) => {
            const ph = (t * 0.9 + (wave.userData.phase as number)) % 1;
            const sc = 0.7 + ph * 2.1;
            wave.scale.set(sc, sc, 1);
            wave.position.z = 0.45 + ph * 0.75;
            (wave.material as THREE.MeshBasicMaterial).opacity = on ? 0.55 * (1 - ph) : 0;
          });
          refs.karaokeNotes.forEach((noteSprite, i) => {
            const ph = (t * 0.32 + (noteSprite.userData.phase as number)) % 1;
            noteSprite.position.set(
              Math.sin(ph * 9 + i * 2.1) * 0.4,
              1.15 + ph * 1.25,
              0.35 + Math.cos(ph * 7 + i) * 0.18,
            );
            (noteSprite.material as THREE.SpriteMaterial).opacity = on ? 0.9 * (1 - ph) * Math.min(1, ph * 6) : 0;
          });
          if (refs.karaokeMic) refs.karaokeMic.visible = on && !roamNow.roam;
        }

        // ---- bạn nhậu: mỗi người đi làn riêng, qua vạch, ngồi đúng ghế đã giữ ----
        {
          const list = buddiesRef.current;
          refs.buddyPool.forEach((slot, slotIdx) => {
            const bv = list[slotIdx];
            if (!bv) {
              slot.walk.visible = false;
              slot.seat.visible = false;
              slot.walk.userData.buddyKey = "";
              return;
            }
            slot.shirtMats.forEach((m) => m.color.set(bv.color));
            const pose = guestSeatPose(bv.seatIndex, !!vipTier);
            const seatPos = new THREE.Vector3(pose.x, pose.y, pose.z);
            // đổi ghế khi đang ngồi: đứng dậy đi sang ghế trống mới rồi ngồi xuống
            if (bv.phase === "seated" && slot.seat.userData.seatIndex !== undefined
              && slot.seat.userData.seatIndex !== bv.seatIndex
              && slot.walk.userData.movingTo !== bv.seatIndex) {
              slot.walk.userData.movingTo = bv.seatIndex;
              slot.walk.position.set(slot.seat.position.x, 0, slot.seat.position.z);
              slot.walk.userData.buddyKey = `${bv.key}-move-${bv.seatIndex}`;
            }
            const moving = slot.walk.userData.movingTo !== undefined
              && slot.walk.userData.movingTo === bv.seatIndex
              && Math.hypot(slot.walk.position.x - pose.x, slot.walk.position.z - pose.z) > 0.12;
            if (bv.phase === "seated" && !moving) {
              slot.walk.visible = false;
              slot.walk.userData.movingTo = undefined;
              slot.seat.visible = true;
              slot.seat.position.copy(seatPos);
              slot.seat.rotation.y = pose.rot;
              slot.seat.userData.seatIndex = bv.seatIndex;
              slot.seat.userData.home = seatPos.clone();
              slot.seat.userData.homeRot = pose.rot;
              if (slotIdx === 0) refs.npcs.set("buddy", slot.seat);
              animateIdle(slot.seat, t + slotIdx, dt, karaokeRef.current);
            } else {
              slot.seat.visible = false;
              slot.walk.visible = true;
              const walk = slot.walk;
              if (walk.userData.buddyKey !== bv.key && !moving) {
                walk.userData.buddyKey = bv.key;
                walk.userData.buddyStart = nowMs;
                // mỗi người xuất phát lệch nhau, không chồng lên nhau
                if (vipTier) {
                  // bạn nhậu bước qua cửa phòng VIP rồi mới tới ghế riêng
                  walk.position.set(VIP_ROOM_POS[0] + 3.6, 0, 4.75 + slotIdx * 0.4);
                } else {
                  walk.position.set(5.5 + slotIdx * 0.85, 0, 12.7 + (slotIdx % 3) * 0.45);
                }
              }
              if (moving) {
                // đi thẳng tới ghế mới, tránh bàn bằng điểm vòng ngoài
                const target = new THREE.Vector3(pose.x, 0, pose.z);
                const dx = target.x - walk.position.x;
                const dz = target.z - walk.position.z;
                const dist = Math.hypot(dx, dz) || 1;
                const step = Math.min(dist, dt * 1.55);
                walk.position.x += (dx / dist) * step;
                walk.position.z += (dz / dist) * step;
                walk.rotation.y = Math.atan2(dx, dz);
                animateWalk(walk, dt, 1.55);
                if (dist <= 0.13) slot.walk.userData.movingTo = undefined;
              } else {
                // làn đi riêng theo slot: qua vạch, vào quán, tới đúng ghế của mình
                const lane = (slotIdx % 3 - 1) * 0.55;
                const vx2 = VIP_ROOM_POS[0];
                const path: Array<[number, number]> = vipTier
                  ? [
                      [vx2 + 3.6, 4.75 + slotIdx * 0.4],
                      [vx2 + 3.6 + lane * 0.4, 3.35],
                      [vx2 + 2.2 + lane, 2.15],
                      [vx2 + 0.9 + lane, 1.15],
                      [pose.x + (pose.x > vx2 - 0.6 ? 0.55 : -0.2), pose.z + 0.8],
                      [pose.x, pose.z],
                    ]
                  : [
                      [5.5 + slotIdx * 0.85, 12.7 + (slotIdx % 3) * 0.45],
                      [0.95 + lane, 12.7],
                      [0.95 + lane, 4.85],
                      [1.7 + lane * 0.6, 1.3],
                      [pose.x + Math.sign(pose.x || 1) * 0.55, pose.z + 0.75],
                      [pose.x, pose.z],
                    ];
                const totalMs = vipTier ? 6400 + slotIdx * 650 : 7200 + slotIdx * 650;
                const prog = Math.min(1, (nowMs - (walk.userData.buddyStart as number)) / totalMs);
                const segLens = path.slice(1).map((pt, i) => {
                  const prevPt = path[i] ?? pt;
                  return Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]);
                });
                const totalLen = segLens.reduce((a, b) => a + b, 0);
                let remain = prog * totalLen;
                let placed = false;
                for (let i = 0; i < segLens.length; i++) {
                  const len = segLens[i] ?? 0;
                  const a = path[i] ?? [0, 0];
                  const b = path[i + 1] ?? a;
                  if (remain <= len || i === segLens.length - 1) {
                    const f = len > 0 ? Math.min(1, remain / len) : 1;
                    walk.position.set(a[0] + (b[0] - a[0]) * f, 0, a[1] + (b[1] - a[1]) * f);
                    walk.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
                    placed = true;
                    break;
                  }
                  remain -= len;
                }
                if (placed && prog < 1) {
                  const stepped = animateWalk(walk, dt, totalLen / (totalMs / 1000), {
                    wave: prog > 0.85,
                  });
                  if (stepped && prog > 0.35 && slotIdx === 0) {
                    footstep(vipTier ? "carpet" : walk.position.z > 5.2 && walk.position.z < 12.2 ? "road" : "tile");
                  }
                } else {
                  animateIdle(walk, t, dt);
                }
              }
            }
          });
        }

        // người chơi ngồi: thở nhẹ / đung đưa hát karaoke cầm mic
        if (refs.hero && !roamNow.roam) {
          animateIdle(refs.hero, t, dt, karaokeRef.current && customerMode);
        }

        // tình huống bất ngờ quanh quán: dựng nhóm diễn viên khi đổi sự kiện
        {
          const sev = streetEventRef.current;
          const holder = scene.getObjectByName("streetEventHolder") as THREE.Group | undefined;
          if (!sev && holder) {
            scene.remove(holder);
          } else if (sev && !vipTier) {
            if (!holder || holder.userData.visualKey !== sev.key
              || holder.userData.escalated !== !!sev.escalated
              || holder.userData.resolved !== !!sev.resolved) {
              if (holder) scene.remove(holder);
              const fresh = buildStreetEventGroup(sev);
              fresh.name = "streetEventHolder";
              fresh.userData.escalated = !!sev.escalated;
              fresh.userData.resolved = !!sev.resolved;
              scene.add(fresh);
            }
            const current = scene.getObjectByName("streetEventHolder") as THREE.Group | undefined;
            if (current) animateStreetEvent(current, sev, t, Math.min(0.05, dt || 0.016));
          }
          // bong bóng thoại của tình huống neo trên đầu nhân vật chính
          const sb = streetBubbleRef.current;
          if (sb) {
            if (sev && !vipTier) {
              const [evx, evz] = STREET_EVENT_POS[sev.locationId];
              anchor.set(evx, 2.25, evz).project(camera);
              const bw2 = mount.clientWidth;
              const bh2 = mount.clientHeight;
              const vis2 = anchor.z < 1 && anchor.x > -1.05 && anchor.x < 1.05 && anchor.y > -1.1 && anchor.y < 1.1;
              sb.style.opacity = vis2 ? "1" : "0";
              sb.style.transform =
                `translate(-50%, -100%) translate(${((anchor.x * 0.5 + 0.5) * bw2).toFixed(1)}px, ${((-anchor.y * 0.5 + 0.5) * bh2).toFixed(1)}px)`;
            } else {
              sb.style.opacity = "0";
            }
          }
        }

        // bong bóng thoại neo trên đầu người nói
        const bubble = speechRef.current;
        if (bubble) {
          const sp = serve.speech;
          const speakerGroup = sp
            ? (sp.speaker === "player" ? refs.hero
              : refs.npcs.get(sp.npcId)
                ?? (sp.npcId.startsWith("guest-table-")
                  ? refs.customerGroups.get(Number(sp.npcId.slice("guest-table-".length)))
                  : undefined))
            : undefined;
          if (sp && speakerGroup) {
            anchor.set(
              speakerGroup.position.x,
              sp.speaker === "player" ? 1.62 : sp.npcId.startsWith("guest-table-") ? 1.6 : 1.98,
              speakerGroup.position.z,
            ).project(camera);
            const bw = mount.clientWidth;
            const bh = mount.clientHeight;
            const visible = anchor.z < 1 && anchor.x > -1.1 && anchor.x < 1.1 && anchor.y > -1.15 && anchor.y < 1.15;
            bubble.style.opacity = visible ? "1" : "0";
            bubble.style.transform =
              `translate(-50%, -100%) translate(${((anchor.x * 0.5 + 0.5) * bw).toFixed(1)}px, ${((-anchor.y * 0.5 + 0.5) * bh).toFixed(1)}px)`;
          } else {
            bubble.style.opacity = "0";
          }
        }

        // chiếu bong bóng order lên màn hình, neo theo bàn 3D
        const w = mount.clientWidth;
        const h = mount.clientHeight;
        tablesRef.current.forEach((_tb, i) => {
          const el = overlayRefs.current[i];
          if (!el) return;
          const [x, z] = tablePosFor(visual)[i] ?? [0, 0];
          anchor.set(x, 1.72, z - 0.35).project(camera);
          const overlay = overlaysRef.current[i];
          const needsAttention = !!overlay?.attention;
          const behind = anchor.z >= 1 || anchor.z <= -1;
          // Bàn có đơn không bao giờ biến mất: kẹp bong bóng vào mép màn hình
          // như chỉ báo hướng khi camera quay đi / bàn ra ngoài khung.
          const rawX = (anchor.x * 0.5 + 0.5) * w;
          const rawY = (-anchor.y * 0.5 + 0.5) * h;
          const clampedX = Math.max(78, Math.min(Math.max(78, w - 78), behind ? (anchor.x >= 0 ? 78 : w - 78) : rawX));
          const clampedY = Math.max(92, Math.min(Math.max(92, h - 24), behind ? 92 : rawY));
          const offscreen = behind || Math.abs(anchor.x) >= 0.98 || Math.abs(anchor.y) >= 1.05;
          const visible = !vipTier && (needsAttention || !offscreen);
          el.style.opacity = visible ? (needsAttention ? "1" : "0.72") : "0";
          el.style.pointerEvents = visible ? "auto" : "none";
          el.style.zIndex = needsAttention ? "25" : "10";
          el.style.outline = needsAttention && offscreen ? "3px dashed rgba(251,191,36,.95)" : "";
          el.style.outlineOffset = needsAttention && offscreen ? "2px" : "";
          el.title = needsAttention && offscreen ? "Bàn đang gọi món ở hướng này — bấm để xử lý đơn" : "";
          el.style.transform =
            `translate(-50%, -100%) translate(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px)`;
        });

        renderer.render(scene, camera);
      } catch {
        // một frame lỗi không làm sập vòng lặp
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && mesh.geometry !== cityShared.bodyGeo && mesh.geometry !== cityShared.planeGeo) {
          mesh.geometry.dispose();
        }
      });
      pmrem.dispose();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
      cameraApi.current = null;
    };
    // tables đồng bộ qua ref mỗi frame; đổi hạng quán/chế độ thì dựng lại cảnh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tierIndex, customerMode, visualKey, roam, cityNonce, uniformTheme, vipTier, vipThemeId, vipThemeName, vipServerStyle, vipServerColor, vipLight]);

  if (webglFailed) {
    return (
      <div className="grid h-full grid-cols-2 content-center gap-2 bg-[#1a140f] p-3" role="group" aria-label="Bàn khách (chế độ 2D)">
        <p className="col-span-2 text-center text-sm text-amber-100/80">
          Trình duyệt không hỗ trợ WebGL nên quán hiển thị dạng 2D — vẫn chơi bình thường.
        </p>
        {overlays.map((o) => (
          <button key={o.id} type="button" aria-label={o.ariaLabel} onClick={() => onTableClick(o.id)}
            className={`rounded-xl border px-2 py-2 text-left ${o.highlight ? "border-emerald-300 bg-emerald-400/20" : "border-white/15 bg-black/40"}`}>
            {o.content}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={mountRef} className="gqn-scene-muted absolute inset-0 [&>canvas]:block" />
      {overlays.map((o, i) => (
        <button
          key={o.id}
          ref={(el) => { overlayRefs.current[i] = el; }}
          type="button"
          aria-label={o.ariaLabel}
          onClick={() => onTableClick(o.id)}
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute left-0 top-0 z-10 max-w-52 rounded-xl border px-2 py-1.5 text-left shadow-lg backdrop-blur-sm transition-colors ${
            o.attention === "ready"
              ? "animate-pulse border-emerald-300 bg-emerald-950/92 ring-4 ring-emerald-400/70"
              : o.attention === "urgent"
                ? "animate-pulse border-red-300 bg-[#2a1210]/94 ring-4 ring-red-500/70"
                : o.attention
                  ? "border-amber-300 bg-[#241806]/94 ring-2 ring-amber-400/70"
                  : o.highlight
                    ? "border-emerald-300 bg-emerald-950/85 ring-2 ring-emerald-300/60"
                    : "border-amber-100/25 bg-[#171208]/85"
          }`}
          style={{ willChange: "transform" }}
        >
          {o.content}
        </button>
      ))}
      {speech && (
        <div ref={speechRef} role="status" aria-label={`${speech.name} nói: ${speech.text}`}
          className="pointer-events-none absolute left-0 top-0 z-30 w-max max-w-60 opacity-0 transition-opacity duration-200"
          style={{ willChange: "transform" }}>
          <div className={`anim-pop relative rounded-2xl px-3 py-2 shadow-2xl ring-1 ${
            speech.speaker === "player"
              ? "bg-emerald-50 text-emerald-950 ring-emerald-300"
              : "bg-amber-50 text-amber-950 ring-amber-300"
          }`}>
            <div className={`text-[10px] font-extrabold uppercase tracking-wide ${
              speech.speaker === "player" ? "text-emerald-700" : "text-amber-700"
            }`}>{speech.name}</div>
            <div className="text-sm font-bold leading-snug">{speech.text}</div>
            <span aria-hidden="true" className={`absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 ${
              speech.speaker === "player" ? "bg-emerald-50" : "bg-amber-50"
            }`} />
          </div>
        </div>
      )}
      {streetEvent && (
        <div ref={streetBubbleRef} role="status"
          aria-label={`${streetEvent.speaker} nói: ${streetEvent.dialogueText}`}
          className="pointer-events-none absolute left-0 top-0 z-30 w-max max-w-56 opacity-0 transition-opacity duration-200"
          style={{ willChange: "transform" }}>
          <div className={`anim-pop relative rounded-2xl px-3 py-2 shadow-2xl ring-1 ${
            streetEvent.tone === "positive"
              ? "bg-emerald-50 text-emerald-950 ring-emerald-300"
              : streetEvent.escalated
                ? "bg-red-50 text-red-950 ring-red-400"
                : "bg-amber-50 text-amber-950 ring-amber-300"
          }`}>
            <div className="text-[10px] font-extrabold uppercase tracking-wide opacity-70">
              {streetEvent.icon} {streetEvent.speaker}
            </div>
            <div className="text-[13px] font-bold leading-snug">{streetEvent.dialogueText}</div>
            <span aria-hidden="true" className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-inherit" />
          </div>
        </div>
      )}
    </div>
  );
}
