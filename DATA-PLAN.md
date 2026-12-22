# Data Plan

No external data sources: the artifact is populated by user input and its own actions.

## Build-time generated imagery (owned bytes in `client/src/assets/`)

Semi-realistic painterly illustrations generated for this game and stored
in the artifact (no remote/CDN URLs at runtime):

- `tavern-night.webp` — Vietnamese sidewalk tavern at night (login/story hero).
- `street-day.webp` — Saigon neighborhood street and market by day (daytime hero).
- `dishes.webp` — 3×3 sprite sheet of the nine core dishes (menu/kitchen/order bubbles).

All three were resized/compressed for free-hosting quotas (~650KB total).
Regional scenes (4 regions × 50) are data-driven procedural 3D variations,
not 200 handcrafted models. VIP custom-scene photos are user uploads stored
per account in blob storage; they are private and never published.

## Reference-inspired social table + admin/recovery (2026-12-22)

- The user asked to reference https://nhauonline.site/ and adapt improvements.
  Only general gameplay ideas were adapted in original form (8-seat social
  table with invite code, circular seat map, identity/shirt customization,
  starting-drink choice with designated-driver badge, compact HUD, table chat
  with quick phrases, social action bar, staff NPC roles, central table
  objects, responsible-drinking reminders). No assets, characters, text,
  code, or exact layout were copied from that site.
- Social tables are real multi-client state in this artifact's own database
  (tables/seats/messages), synchronized by polling server actions.
- Forgot password uses hashed one-time recovery codes (shown once at
  registration or generated in account settings) plus admin-issued reset
  codes from reset requests. No email is sent in this local test build.
- Admin dashboard is role-gated server-side on every admin action. A local
  test admin account is seeded by migration 0004 at the owner's request.
- VIP entitlement is server-authoritative (admin grant or earned milestone
  recorded server-side); the old client-side `vipTest` save flag is ignored
  and stripped on save.

## YouTube music playlists (2026-12-22)

- Owner/host-selected YouTube videos and playlists are stored only as validated
  YouTube IDs plus oEmbed title/channel metadata in this artifact's database.
  Playback uses the official YouTube IFrame Player API and the
  `youtube-nocookie.com` embed host; no audio/video is downloaded, proxied, or
  extracted. Official API reference:
  https://developers.google.com/youtube/iframe_api_reference
- Metadata is fetched without a YouTube API key from YouTube oEmbed for the
  canonical watch/playlist URL. Thumbnail bytes returned by oEmbed are copied
  into artifact blob storage and rendered from owned storage; the player itself
  remains YouTube's visible embedded player with native controls/attribution.
- Social-table playback state is server-authoritative and host-only for shared
  controls. Guests enable playback locally, poll the shared state, and adjust
  only local volume/mute. Song requests require host approval.

## Admin global music (2026-12-22)

- Both music systems coexist: per-table/owner YouTube music stays as before,
  and a new Admin-controlled global music layer (off / built-in lo-fi /
  YouTube) takes precedence for every logged-in player who enabled game
  music on their device. Turning global music off returns each player to
  their table/owner/lo-fi source; table queues and playlists are preserved.
- Global state is a server-side singleton (`global_music_state`) with source,
  current playlist/item, playing/paused, position + server timestamp,
  shuffle/repeat, announcement, updated-by admin and a revision counter.
  Clients poll `getGlobalMusic` every 3s and compute the current position
  from the server timestamp, correcting drift over ~3.5s.
- Global playlists reuse `music_playlists`/`music_playlist_items` with
  `is_global=1`; only server-authorized admins can view/control them or the
  global state. Players only receive the current item/now-playing metadata.
  Admins can also copy one of their own playlists into a global playlist.
- Ended/error reports from players must match the current item + revision,
  so the server advances the global queue exactly once; private/blocked/
  non-embeddable items are marked error and skipped for everyone. Transient
  player errors (codes 5/153) do not mark the item.
- Every admin global-music control/playlist change and automatic skip is
  written to the admin audit log. Playback still uses the official YouTube
  IFrame player; each player keeps local volume/mute and must tap once to
  enable sound (browser autoplay policy).

## City corner + procedural 5 km map (2026-12-22)

- The quán now sits on the northwest corner of a four-way intersection
  (three-way alley variant for mountain/highland/island/garden scenes):
  two crossing paved roads with lane markings, curbs, sidewalks, zebra
  crossings, stop lines, manholes/drains, street-name signs, lamp posts,
  trees, power poles/wires, parked motorbikes, a street cart and
  neighboring Vietnamese shophouses with signs/awnings/balconies.
- Traffic lights cycle NS green/yellow, all-red, EW green/yellow with
  pedestrian signals and a countdown board. Vehicles (motorbikes dominant,
  cars/taxis, bicycles, delivery bikes, occasional bus/truck) follow
  straight/turning routes, brake at stop lines on red/yellow, queue behind
  the vehicle ahead, signal turns, and show brake/headlights at night.
  Pedestrians wait at curbs and cross on their green.
- Surrounding buildings were rendering near-black (dark silhouette
  materials + weak ambient/hemisphere + close fog). Fixed with brighter
  ambient/hemisphere/directional light by sky luminance, pastel facade
  palettes per region, emissive/basic-material signs and windows, colored
  skyline and fog pushed to 85–330 units.
- Procedural city within a displayed 5 km radius (`client/src/cityGen.ts`):
  deterministic seeded grid roads, diagonal avenue, river/canal + bridge
  where region-appropriate, blocks with shops/houses/apartments/offices,
  parks, parking, POIs (market, park, school, hospital, bus stop, stadium,
  library, walking street, fuel), street/district names. World scale is
  compressed for playability: 340 world units display as 5 km
  (≈14.7 m/unit); the UI states this honestly.
- Rendering uses chunked streaming around the player/quán with
  InstancedMesh bodies/roofs/signs/awnings/windows/trees and LOD detail
  rings; quality settings (Thấp/Vừa/Cao) change view blocks and traffic
  count. Seed/density/quality/region style persist per account in
  localStorage on the device; regenerating only changes the local city,
  never another player's social table.
- World map panel shows the 5 km boundary, road grid, river, quán,
  player heading, POIs with distances, click-to-set waypoint with route
  line/compass, distance-to-quán and fast return. Free-roam/driving now
  covers the generated streets with building/vehicle collisions and a
  boundary message/barrier ring.

## Music frame close/hide controls (2026-12-22)

- All three music frames (owner/quán, per-table, Admin global) now have
  labeled Vietnamese controls: “Thu nhỏ”, “Ẩn khung”, and “Tắt nhạc”
  (exit player on this device only). Esc collapses an expanded frame.
- Mini mode keeps a compact visible YouTube player (never a hidden
  iframe used as background audio) in a small draggable pill showing
  source (Quán/Bàn/Admin), play state and mute; reopening restores the
  frame and resyncs table/Admin position. “Tắt nhạc” pauses/opt-outs
  locally, removes the frame, and leaves a small reopen pill; it never
  changes shared table/Admin state or deletes playlists/queues.
- Frame mode (expanded/mini/off), pill position, and local volume/mute
  persist per device in localStorage.

## Role separation + guest economy + tạp hoá + buddies + karaoke speaker + VIP (2026-12-22)

- Strict role separation: owner screen (management, service shift, owner
  items/quests, procurement, revenue, owner playlist, karaoke equipment,
  VIP pricing/rules, uniform theme, guest-request inbox) vs guest screen
  (table/menu/order, bill/split, guest bag, guest wallet/loyalty/title,
  tạp hoá shopping, call buddies, guest quests/collections, karaoke
  request/sing/queue/duet, VIP booking, safe ride). Shared basics only:
  map, profile, local volume/mute, global music, lobby role switch with
  confirmation. Separate wallets (tiền quán vs ví khách, transfer only in
  lobby/profile), separate inventories (owner ITEMS vs 36 guest items with
  `g-` ids; server rejects non-`g-` ids in the guest bag), separate quests.
- Tạp hóa Cô Sáu stands directly opposite the quán across the main road
  with a zebra crossing in front of the quán; guest free-roams across,
  talks to the shopkeeper, browses 6 categories with day-rotating
  stock/promotions/limited items, cart + checkout from guest wallet,
  receipt, loyalty and shopkeeper friendship. Owner procurement stays at
  the daytime market; owner cannot use the guest shop UI.
- Call drinking buddies (guest-only): 8 NPC buddies with personality,
  favorite dish/drink, non-alcoholic/allergy notes, birthday, story quest,
  friendship, distance/ETA, unlocks and mood; phone UI, accept/decline/busy,
  reserved seat, visible walk from across the street over the zebra into
  the seat, greeting, ordering favorites, chat, duet, gift reactions,
  split/treat bill, safe-ride departure. Real players via existing 8-seat
  table invite code.
- Karaoke speaker: loa kẹo kéo is wheeled beside the table before singing
  (woofer/tweeter, LED ring + EQ, handle/wheels, knobs, Bluetooth light,
  animated sound waves + music notes, vibration), singer holds a mic,
  original backing track plays and ducks background music, lyrics line
  highlight + rhythm score/combo, queue/duet/tips, curfew + volume limit
  from owner settings, speaker stored afterward. Guest can rent the house
  speaker or buy loa mini/mic/pin/LED at the tạp hoá; owner only manages
  equipment/price/limits. YouTube remains official-embed only via existing
  owner/host/Admin music systems; karaoke backing is original WebAudio.
- VIP private rooms: 3 tiers (Thường/Sang/Chủ tịch), real 3D room (sofa,
  glass table, TV karaoke, photo backdrop, curtain/door, decor), dedicated
  VIP server (greets, orders, ice/water, karaoke, cake/event, bill, safe
  ride), premium menu, fee/min-spend/capacity/duration, invite buddies or
  real players by table code, bill/split/tip. Owner sets price multiplier,
  min spend, staff name, availability and noise rule.
- Five directions applied: guest economy (loyalty, titles, coupons,
  birthday gifts, tạp hoá points, spending milestones, wallet history,
  promotions, collections), buddy stories, 10 table events (birthday,
  reunion, year-end, football, rain, blackout, MC, lucky table, surprise,
  karaoke contest), two-role loop via guest requests answered by owner
  (complimentary item/coupon/apology), safety (water reminders, sober
  driver badge, ride vouchers, alcohol cap + server reminder, zebra
  crossing, late-night volume reduction, buddy check-in).
- Server outfits: adult 21+ tasteful uniforms (tạp dề, áo dài cách tân,
  đầm phục vụ, vest, VIP đen vàng) chosen by owner; fitted dress/áo dài,
  belt, name tag, heels; male vest/bowtie/rolled sleeves. No nudity or
  harassment mechanics; guests compliment/tip respectfully.
- Human-like walking: articulated rig (thigh/knee/ankle, shoulder/elbow,
  torso/head) with alternating steps, knee bend, heel-to-toe roll,
  opposite arm swing, bob/hip sway, head stabilization, stride matched to
  speed, tray-carrying gait, elderly gait for chú Ba/bác Năm, karaoke sway,
  wave greeting, footstep sounds by surface (tile/pavement/road/carpet).

## Guest jobs / broke flow + VIP themes + multi-buddy seats (2026-12-22)

- Guest-only job board ("Việc làm / Nhiệm vụ kiếm tiền"): 20 jobs across việc
  nhanh, việc theo ca, nhiệm vụ bạn bè, nhiệm vụ khu phố, việc kỹ năng and
  việc khẩn khi hết tiền; daily/weekly/story cadence, difficulty, employer/NPC,
  location + waypoint in the 5 km city, travel/time/energy cost, required
  tool/skill, pay + tip chance, loyalty/friendship/civil rewards, cooldown and
  partial-pay failure/retry rules. Each job plays as travel + a minigame
  (timing/sequence/count/choice), not click-to-claim. Guest skills (giao hàng,
  giao tiếp, sức bền, kỹ thuật, biểu diễn, lái xe an toàn), work tools bought
  at tạp hoá Cô Sáu, employer reputation, earnings history, titles. Driving
  jobs are blocked while intoxicated until water/rest. Owner screen only sees
  labor-market aggregates, never the guest job board or wallet controls.
- Broke flow never soft-locks: insufficient-funds actions open the job board
  with options — emergency jobs, sell guest items back, buddy loan (friendship
  gated), ghi sổ nợ quán with a loyalty/reputation limit, no interest, clear
  due day, reminders, overdue loyalty/reputation/friendship consequences and
  repayment UI, loyalty exchange for coupon/credit, budget non-alcoholic menu,
  rest and sleep to next day. No loan-shark or gambling mechanics.
- VIP rooms expanded to 10 selectable 3D scene themes (Sài Gòn skyline sân
  thượng, neon karaoke, vườn nhiệt đới, biển hoàng hôn, cổ điển gỗ/đồng,
  doanh nhân đen–vàng, sinh nhật pastel, phố cổ Hội An đèn lồng, miền Tây
  sông nước, Bắc Bộ trà sen), each with distinct geometry/decor/lighting/view
  backdrop, sofa/table, karaoke speaker+mic stand, lyrics TV, photo backdrop,
  door/curtain and a dedicated-server path. Guest previews a theme in 3D,
  picks tier/capacity/duration/min-spend/event setup/server style before
  booking; owner toggles themes/server styles, prices and rules. Lighting
  modes (ấm/neon/tiệc) switch in-room.
- VIP servers are adults in a 21+ venue: female servers have a fuller bust,
  fitted evening dress/áo dài cách tân with elegant neckline, waist emphasis,
  tasteful slit, heels, jewelry and name tag; male servers wear stylish
  black–gold vests. Outfit colors vary by theme. No nudity, explicit
  animations or harassment mechanics; respectful compliment/tip only. The
  dedicated server greets/escorts, takes orders, serves with a tray, refills,
  operates karaoke, handles cake/bill and calls a safe ride.
- Multi-buddy seating: calling several buddies assigns each accepted person a
  distinct empty seat (guest table 8 seats, VIP by tier capacity), reserved
  immediately on acceptance with name/ETA on the seat map; host can tap an
  empty seat to preselect it or move a seated buddy to another empty seat
  (stand-walk-sit). Buddies walk offset lanes to their own chairs and sit
  facing the table; decline/cancel/leave frees the seat and auto-calls the
  waitlist. Over-capacity invites warn first and offer waitlist, a larger VIP
  room or the 8-seat real-player table, whose seats remain server-authoritative
  (unique table+seat and table+account indexes) against race conditions.

## Admin new-registration notifications (2026-12-22)

- Every successful registration and every new waitlist join (capacity full)
  writes a persistent `admin_notifications` row (kind, account id if any,
  username, email, status active/queued/waitlisted, source `unknown` — no
  invasive tracking to distinguish public link vs local, created time).
  A unique `dedupe_key` (`registration:<accountId>` / `waitlist:<waitlistId>`)
  prevents duplicates on form retries/double-submit. No password, recovery
  code, date of birth, or session token is stored in notifications.
- Read state is per-admin (`admin_notification_reads`): each Admin marks
  read independently; unread notifications persist while an Admin is
  offline and surface on next login. Deleting an account also deletes its
  notifications and that account's read rows.
- Admin UI: bell with unread badge in the game header, character-creation/
  story screens, and inside the Admin panel; inbox drawer with
  all/registration/waitlist filters, mark one/all read, click-through to
  Admin → Người dùng pre-searched by username, waitlist detail list
  (position/username/email/time) in the drawer and Admin overview, and
  per-admin settings (in-game toast, chime sound, browser notifications,
  waitlist alerts; badge/inbox always on). Clients poll every 15s.
- Browser notifications require explicit permission via a button and only
  work while the game tab is open/backgrounded. No email/SMS/push/webhook
  is configured or faked; the UI states this limitation. All notification
  actions are server-side role-gated to Admin.

## Admin top-up + cô bán vé số lottery (2026-12-22)

- In-game virtual money only: Admin top-up credits/debits the guest wallet
  or owner/quán balance stored in the player's save, server-side, with
  per-transaction/per-day limits, idempotency keys, reversal entries (never
  deleting history), audit log, player in-game notification/receipt and
  delta sync to the HUD. No real-money payment, cash-out or bank/e-wallet
  transfer. UI labels: “Tiền trong game • Vé số mô phỏng, không phải vé số
  thật, không đổi ra tiền thật.”
- Cô Tư bán vé số NPC walks a route (quán sidewalk → zebra → tạp hoá Cô Sáu
  → quán/VIP entrance) with conical hat, ticket fan and bag; guest-only
  ticket buying (owner screen only sees her as street life), friendship,
  small talk, lucky stories labeled entertainment, tipping.
- Traditional Vietnamese lottery structure as reference (schedule checked
  2026-12-22, e.g. https://quaythuxs.org/lich-mo-thuong/): Miền Nam 21
  stations 16:15, Miền Trung 14 stations 17:15, Miền Bắc shared 27-prize
  draw rotating Hà Nội/Quảng Ninh/Bắc Ninh/Hải Phòng/Nam Định/Thái Bình
  18:15 Asia/Saigon. Trung/Nam 6-digit tickets, 18 prize numbers, tiers
  Đặc biệt/Phụ đặc biệt/Khuyến khích/Nhất–Tám; Bắc 5-digit + symbol, 27
  prize numbers, tiers Đặc biệt/Phụ/Khuyến khích/Nhất–Bảy. Prize amounts
  scaled to the game economy; exact table + odds shown before purchase.
- Catalog of 64 ticket designs: 63 provinces/cities (pre-merger names
  matching traditional station names) grouped Bắc/Trung/Nam/Miền Tây plus
  1 Quán Chú Ba souvenir design, with search/filter and collection album.
  The UI states not every province is its own station; playable draws map
  to the station schedule above.
- Draws are simulated server-side only (never official results): seed is
  generated and its SHA-256 commitment published before the draw, results
  derive deterministically from the seed, seed is revealed after the draw
  for verification. Lazy execution at station time; Admin may simulate the
  next draw early in-game (labeled) or run a separate labeled test draw
  that never touches sold tickets. Sold tickets/results cannot be edited.
- Responsible play (21+ registration): Admin-configurable daily ticket cap
  (default 20), player self-limit and pause 1/7/30 days, spending history,
  no buying with ghi-sổ debt, no buying while intoxicated, insufficient
  funds blocked, prize claim expiry 30 days, anti-chasing reminders.
  Winnings go to the guest wallet; jobs remain the main income.
- Owner tray/menu fix (same build): “THỰC ĐƠN BÁN” and “KHAY ĐÃ CHÍN”
  sections always accessible in owner service mode, full menu with
  search/category filter, price/cost/stock/cook time/profit/unlock level
  and exact cannot-sell reasons, tray slots/quantity/cooking progress/
  total value/discard, tap order highlights the matching dish and
  auto-holds a ready matching tray item, ready dishes auto-selected,
  mini music pill moved to the top so it no longer covers menu cards.

## VIP room interior fix (2026-12-22)

- Root cause of "phòng vip chưa thấy không gian bên trong": the free camera
  clamped its orbit target to the street bounds x[-14,22] every frame, while
  the VIP room sits at x=-42, so booking/preview dragged the view back to the
  street; booking also reopened the VIP panel over the canvas. Fixed by
  clamping target/camera inside the room, entering the room on booking with
  the panel closed, and separating "booked" from "inside" (leave keeps the
  booking, bill, buddies and bag; re-enter via "Vào phòng VIP").
- Interior is a navigable 3D room: front wall with an opening door, ceiling
  or pergola by theme, sofa L + armchairs + chairs around the table, dishes/
  drinks/ice bucket on the table (served dishes land on the VIP table),
  karaoke TV + speakers + mic stand, minibar, photo corner with ring light,
  art, plants, window backdrop, themed decor for all 10 themes. Guests can
  walk inside (joystick/WASD, collisions), sit, order, sing, call the
  dedicated server (who greets at the door and serves), invite buddies who
  enter through the door to distinct seats, and exit/re-enter.
- Camera presets inside: Tự do, POV, Nhân vật, Bàn VIP, Karaoke/TV, Trên
  cao, all clamped inside the room. Room HUD shows plan, room/theme, time
  remaining and guest count. Owner role can preview interiors from Quản lý
  (view/manage only, no guest controls).

## Cô Tư discoverability + YouTube fix + mobile game UI (2026-12-22)

- Cô Tư was coded but hard to notice: small ticket fan, no nameplate, not
  clickable, no tutorial. Fixed: floating nameplate sprite "🎟️ Cô Tư · Bán
  vé số", large hand-held ticket board (draw times/prices), periodic speech
  rao, direct 3D click on NPCs (cô Tư/cô Sáu/chú Ba/Linh/...) via raycast,
  minimap marker "CÔ TƯ 🎟️" from live NPC position, first-time objective +
  floating quest chip "Tìm cô Tư bán vé số — Gọi cô tới bàn", 4-step buying
  guide and her current route status in the lottery panel, purchase callback
  updates the tutorial counter and cô hands over the ticket in dialogue.
  Owner sets whether she may sell inside the quán (route changes to
  sidewalk/tạp hoá/intersection) and commission %; owner screen has no
  guest ticket-buying controls.
- YouTube "cannot open/play": playerVars lacked `origin`/`enablejsapi`,
  which makes YouTube reject the API in embedded iframes (error 153). Added
  both, a one-tap embeddable demo track (lo-fi livestream jfKfPfyJRdk,
  oEmbed-verified 2026-12-22) that creates/uses a playlist and plays in the
  official player, in-panel diagnostics (player ready, video id, state,
  seconds) and an "Mở trên YouTube" fallback link. Playback state remains
  truthful from player events; no fake playing state.
- Dedicated mobile layout: guest and owner function docks move to a
  thumb-reach bottom row on phones (vertical right dock on sm+), owner
  panels become bottom sheets, guest scene is taller on mobile, safe-area
  padding on bottom docks. Portrait social/table mode and landscape
  free-roam joystick/camera remain.

## Cập nhật 2026-12-22 (nhạc gọn, quay trực tiếp, NPC, panel bếp, VIP)
- Nhạc: một viên nhạc duy nhất ở HUD trên, X đỏ tắt nhạc/đóng khung trên máy (chevron thu gọn, loa tắt tiếng), lỗi YouTube gọn có Thử lại/Nghe lo-fi/X, nút toàn màn hình ở header + dock.
- Quay số trực tiếp trong game do Admin điều khiển (mở/bắt đầu/tạm dừng/công bố từng giải/toàn bộ/hủy hoàn tiền), seed/hash cam kết trước, che số chưa công bố, nhãn rõ vé mô phỏng không phải kết quả chính thức, không đổi tiền thật.
- NPC: hoạt động ambient không đồng bộ (ăn/uống/DÔ/nói/cười/điện thoại/quạt/gãi đầu), nhân viên đi tuần, chú Ba nướng, cô Tư rao; chào NPC mở hội thoại xã giao nhiều câu có lựa chọn đáp, lịch sử, thân thiết, lời chào gặp lại khác câu đầu.
- Panel bếp/khay: kéo cạnh/góc chỉnh rộng-cao, preset Gọn/Vừa/To, slider, neo trái/phải, vạch chia khay-thực đơn, khay trống một hàng gọn, nhớ bố cục theo máy.
- Phân chia cấp chủ quán Lv1–99 + VIP Miễn phí/Đồng/Bạc/Vàng/Kim Cương theo bảng người dùng duyệt: khay miễn phí cố định 3 phần, VIP chọn khay theo hạng, bonus nấu/phục vụ/kiên nhẫn/boa/combo/bếp, trần giảm nấu 60% và phục vụ +80%. Hạng VIP do máy chủ xác nhận (Admin cấp hạng + số ngày), VIP cũ map sang Bạc giữ ảnh cảnh, chưa thanh toán tiền thật.

## Cập nhật 2026-12-22 (đi chợ menu ngày + khung bếp linh hoạt)

- Đi chợ nguyên liệu là hệ thống game nội bộ, không có nguồn dữ liệu ngoài
  mới và không dùng ảnh remote mới (icon nguyên liệu + DishImage sẵn có).
  Catalog dùng chung client/server ở `server/src/marketCatalog.ts`: 8 sạp,
  23 nguyên liệu, công thức 19 món, giá/tồn/độ tươi deterministic theo
  ngày/vùng/thời tiết/sự kiện/hạng quán. Client chỉ hiển thị báo giá;
  action `buyMarketIngredients` tính lại giá, tồn sạp, sức chứa giỏ/kho,
  năng lượng, giảm sỉ/mặc cả/khách quen và phí vận chuyển phía máy chủ,
  trừ Tiền quán và ghi kho theo lô (giá mua/chất lượng/hạn dùng) vào save.
- Vòng ngày của chủ quán: sáng lên menu (preset/sao chép hôm qua/dự báo
  khách-thời tiết-sự kiện, tự tính nguyên liệu thiếu và lãi dự kiến) → đi
  chợ (mặc cả, so sạp, chất lượng, tự xách/xe máy/giao tận quán; đi bộ/lái
  xe tới POI chợ trung tâm hoặc mở nhanh từ dock) → kho & sơ chế → ca tối
  khách gọi theo menu, nấu trừ đúng lô sắp hết hạn trước (thay thế/dự phòng
  cũ giảm chất lượng), hết nguyên liệu ghi rõ món/thiếu gì và mua gấp đúng
  phần thiếu → cuối ngày lô hết hạn thành lãng phí, lô còn hạn mang sang,
  báo cáo doanh thu/boa/chi chợ/lãng phí/gợi ý hôm sau. Save cũ giữ nguyên
  `ingredients` làm dự phòng linh hoạt. Vai khách chỉ thấy còn/hết món theo
  menu+kho, không vào chợ nguyên liệu; tạp hóa Cô Sáu giữ cho đồ cá nhân.
- Admin cấu hình hệ số giá chợ (0,3–3) và sự kiện chợ toàn game trong tab
  Cài đặt (`app_config.market_settings`, ghi audit). VIP chỉ giảm phí giao
  hàng; người chơi miễn phí mua được mọi nguyên liệu cốt lõi, chợ đầu mối
  sỉ mở theo level.
- Khung bếp/thực đơn/khay: kéo tiêu đề di chuyển tự do trong vùng an toàn
  (thả gần mép tự neo), kéo đủ 8 cạnh/góc, chụm hai ngón phóng/thu, slider
  rộng/cao, preset Gọn/Vừa/To, neo trái/phải/trên/dưới/giữa/tự do, thanh
  chia khay-thực đơn, thu nhỏ thành badge, đóng, đặt lại; nhớ bố cục riêng
  theo hướng màn hình (dọc mặc định neo dưới, ngang neo bên). Hàng đơn khách
  nằm trên khung bếp; nội dung co giãn theo kích thước khung.

## Cập nhật 2026-12-22 (Camera/fullscreen/quay vé ngày/món nhanh ×3)

- Camera: menu góc camera trước đây là absolute bên trong dock có overflow
  cuộn nên bị cắt mất (bấm chỉ thấy nút đổi X). Nay menu render qua portal
  cố định trên cùng, neo trên nút và kẹp trong màn hình, có đóng X/Esc/chạm
  ngoài, đặt lại góc nhìn, góc đang dùng được đánh dấu; nút luôn hiện icon
  máy ảnh + chữ Camera.
- Toàn màn hình: thử Fullscreen API thật trên gốc game (kèm webkit prefix,
  navigationUI hide, xin xoay ngang); trình duyệt/iframe chặn thì tự chuyển
  chế độ mở rộng phủ kín cửa sổ trình duyệt kèm thông báo lý do, Esc/thu nhỏ
  để thoát, trạng thái đồng bộ mọi nút.
- Quay vé số ngày hoàn thiện: máy chủ tự quay mọi đài theo lịch hôm nay +
  2 ngày trước đã tới giờ (Nam 16:15/Trung 17:15/Bắc 18:15 Asia/Saigon) kể
  cả không có vé/Admin offline, tạo sẵn kỳ hôm nay để công khai mã cam kết
  trước giờ chốt bán (chốt trước 5 phút, phiên Admin mở bán là ngoại lệ),
  action lịch nền `runScheduledLotteryDraws` mỗi phút + chạy lười khi mở
  game; quay/lĩnh thưởng có điều kiện chống trùng; panel có bảng "Quay vé
  số hôm nay" (đài hôm nay, đếm ngược, giờ chốt, vé chờ/trúng, lĩnh thưởng).
  Vẫn là vé mô phỏng, tiền trong game, không phải kết quả chính thức.
- Bia hơi/bia hơi Hà Nội/trà đá/đậu phộng rang: thời gian chuẩn bị = thời
  gian gốc / 3 (trước bonus, trần giảm nấu 60% giữ nguyên, sàn 0,25s), huy
  hiệu "⚡ NHANH ×3" + số giây ở thực đơn chủ quán/khách; đơn khách toàn món
  nhanh chờ 1/3 thời gian.

## 1.000 tình huống bất ngờ quanh quán (2026-12-22)

- Catalog nội bộ `client/src/surpriseEvents.ts`: đúng 1.000 tình huống
  (SE-0001…SE-1000), 10 nhóm × 100 — giao thông/va chạm nhẹ, cãi nhau/hiểu lầm,
  scandal/tin đồn hư cấu, khách say/quậy nhẹ, hàng xóm/phố phường,
  thời tiết/sự cố quán, mất đồ/nhặt đồ, tình cảm/ghen tuông nhẹ,
  công việc/tiền bạc, sự kiện vui/bất ngờ tốt. Mỗi tình huống là tổ hợp có cấu
  trúc: kịch bản lõi × biến tấu × nhân vật × địa điểm quanh quán × mức độ ×
  hội thoại × lựa chọn/kết quả theo vai chủ quán/khách.
- Không dùng dữ liệu ngoài: mọi nhân vật, tin đồn và sự kiện đều hư cấu trong
  game; va chạm giao thông chỉ ở mức nhẹ, không thương tích nặng, luôn hướng
  tới phân luồng/gọi hỗ trợ/gọi xe cho người đã uống rượu bia.
- Diễn biến 3D trong `Tavern3D.tsx` (nhóm diễn viên tái dùng, tối đa 7 người),
  điều khiển/nhật ký/cài đặt tần suất trong `SurpriseEventLayer.tsx`;
  cài đặt + nhật ký + danh sách đã gặp lưu ở localStorage của máy người chơi.
  Bàn 8 ghế chia sẻ diễn biến qua tin nhắn chung của bàn, chủ bàn chọn xử lý.

## Khay/thực đơn mặc định gọn + khóa bố cục (2026-12-22)

- Theo ảnh người chơi chốt: panel khay & thực đơn mặc định ở giữa hơi lệch
  phải, gọn trong một màn hình, chừa dock phải/dưới; bố cục cũ quá to bị bỏ
  (khóa lưu trữ v2), chỉ bố cục người chơi tự chỉnh sau khi mở khóa mới nhớ.
- Mặc định ĐÃ KHÓA: không kéo dời, không kéo cạnh/góc/chụm phóng thu, ẩn
  hàng neo/slider; bấm "Đã khóa" để mở khóa chỉnh, "Đặt lại mặc định" đưa về
  vị trí/kích thước mặc định và khóa lại. Trạng thái khóa được nhớ theo máy.
- Nội dung nén một màn hình: header mỏng (tiêu đề/khóa/thu nhỏ/đóng), nhân
  viên 1 dòng, bonus tốc độ 1 dòng (chạm xem chi tiết), khay + thực đơn thẻ
  món nhỏ (ảnh/tên/giá/thời gian/Nấu), nhiệm vụ 1 dòng; chỉ danh sách món
  dài mới cuộn trong khung.
- Điều chỉnh tiếp theo cùng ngày: mặc định thu hẹp panel (ngang 440px, dọc
  340px) và neo sát thanh menu icon bên phải với khe nhỏ, lưới món 2 cột;
  "Mặc định"/"Đặt lại mặc định" trở về đúng vị trí gọn bên phải này.
- Rail đơn khách bên trái: thay panel "ĐƠN KHÁCH ĐANG GỌI" lớn bằng rail
  dọc gọn (172–208px) sát mép trái; món mới hiện toast ảnh/tên/bàn ~2,6s
  rồi ẩn xuống dòng icon nhỏ "B1 · Trà đá" + thanh kiên nhẫn + icon trạng
  thái; chạm dòng mở chi tiết khách/thời gian và nút Nấu/Phục vụ ngay; gấp
  nhất xếp trên, đơn gấp nhấp nháy đỏ, chín xanh ✓; cài đặt kích thước
  Nhỏ/Vừa và tự ẩn Tắt/5s/10s (đơn gấp/chín giữ rail hiện), không có đơn
  thì còn tay nắm "🛎 Đơn 0" ở mép trái.
- Nhỏ hơn nữa + trầm màu: rail đơn 148–160px (vừa 184px), panel khay mặc
  định 400×500 (dọc 320×500), thẻ/ô món và chip HUD/dock thu nhỏ; cảnh 3D
  giảm bão hòa (filter canvas saturate .78 + sepia nhẹ, vật liệu kéo về xám
  ấm và lì hơn, hạ exposure/đèn neon/hồng, biển hiệu/bóng đèn bớt chói),
  UI nâu than trung tính một màu nhấn cam trầm, đỏ gấp/xanh chín giữ chức
  năng nhưng trầm hơn — bớt màu, bớt cảm giác AI.
- Nhớ đăng nhập: checkbox "Nhớ đăng nhập trên thiết bị này" ở form đăng
  nhập/đăng ký (autocomplete username/current-password cho trình quản lý
  mật khẩu; KHÔNG lưu mật khẩu thô ở client/DB/log). Bật: phiên 30 ngày,
  token + tên đăng nhập ở localStorage, mở lại game tự vào và xoay token
  (token cũ hủy ngay, gia hạn trượt). Tắt: phiên ngắn 12 giờ ở
  sessionStorage, không nhớ tên. Đăng xuất/"Quên tài khoản trên thiết bị
  này" (Hồ sơ → Bảo mật) hủy phiên máy chủ + xóa dữ liệu nhớ; bỏ chọn
  checkbox xóa tên đã nhớ ngay; đổi/đặt lại mật khẩu thu hồi phiên khác;
  tài khoản bị khóa không tự đăng nhập được. Màn đăng nhập hiện thẻ tài
  khoản đã nhớ với Tiếp tục / Tài khoản khác.

## Vận hành chủ quán (2026-12-22)

- Không có nguồn dữ liệu ngoài mới: catalog cảnh quán/nâng cấp/vật liệu/
  giấy tờ/phạt trong `server/src/ownerOpsCatalog.ts` là dữ liệu game nội bộ.
  P&L, hoà vốn, phạt và giấy tờ là mô phỏng trong game; số tính từ trạng
  thái thật của save (menu, giá, công thức, kho/lô hạn dùng, cảnh, nâng cấp,
  vật liệu, nhân viên) và số ca tối thật (doanh thu món/đồ uống/boa, COGS
  theo lô, mua gấp, hao hụt) ghi vào sổ `ownerOps.ledger` cuối ca.
- Cảnh báo hạn dùng menu/món/lô ở HUD, Vận hành, chợ và ca tối; món quá hạn
  không nấu/bán/spawn, khách chỉ thấy hết món/giảm hôm nay. Bỏ khối
  "Khay đã chín" khỏi panel phải ca tối (panel = Thực đơn bán), món đang cầm
  chỉ hiện chip nhỏ; khay/món chín để quá 45 giây thành quá hạn phục vụ.
- 8 cảnh quán chọn được (preview 3D, khóa cấp/phí chuyển/cooldown, thuê/
  lượng khách/chi tiêu khác nhau, bố cục/biển/bếp/đèn/camera/đạo cụ riêng),
  9 nhánh nâng cấp × 8 vật liệu (giá/bền/bảo trì/thẩm mỹ, thi công theo ngày,
  sửa chữa, hiện hình 3D), server `ownerOpsPurchase` tính lại tiền/cấp.
- Chủ nhà thu tiền nhà + kiểm tra trật tự/tiếng ồn/vệ sinh/PCCC theo trạng
  thái thật, điểm tuân thủ, vạch ranh giới, bố cục, giới hạn dB/giờ karaoke;
  không có cơ chế hối lộ. Việc giấy tờ/thương lượng/vật liệu và việc làm của
  khách yêu cầu rời quán đi theo marker tới NPC trao đổi trực tiếp rồi mới
  xử lý/nhận công; khắc phục tại chỗ làm ngay.

## Làm lại 8 concept quán (2026-12-22)

- Không có nguồn dữ liệu ngoài mới. 8 concept trong
  `server/src/ownerOpsCatalog.ts` (giữ nguyên ID để không phá save) nay là
  8 thế giới 3D dựng riêng trong `client/src/Tavern3D.tsx`
  (`buildConceptWorld`): kiến trúc, mặt bằng bàn (`TABLE_LAYOUTS`), vị trí
  bếp (`CONCEPT_KITCHEN`), bàn ghế, landmark động, bầu trời/fog, camera mở
  đầu + fly-in, vị trí NPC/khách ngồi và đạo cụ nâng cấp đều bám concept.
- Catalog thêm `landmark`/`ambienceLabel`/`riskLabel`; tab Cảnh quán hiện
  silhouette SVG riêng từng concept (`OwnerOpsPanel.tsx`) và xem thử 3D
  đứng ở lối vào concept với bàn có khách.
- Âm thanh môi trường riêng từng concept tổng hợp bằng WebAudio trong
  `client/src/audio.ts` (`setConceptAmbience`), không tải file ngoài.
- Giảm tải: concept ngoài phố không dựng giao thông/nhà phố/tạp hóa/chunk
  thành phố quanh quán (stream khi free-roam ra xa), đạo cụ concept không
  đổ bóng, cache texture biển hiệu.

## Mở rộng 33 cảnh + đổi nhà ngay (2026-12-22)

- Không có nguồn dữ liệu ngoài mới. Catalog `TAVERN_SCENE_STYLES` mở rộng
  8 → 33 concept (thêm `regionTag`/`styleTag` để lọc), mỗi concept có
  layout bàn/kitchen/sky/silhouette/ambience riêng và builder 3D riêng
  trong `buildConceptWorld` (khối "25 CONCEPT MỞ RỘNG").
- Bỏ cooldown chuyển cảnh ở server (`ownerOpsPurchase` kind=scene) và
  client; `cooldownDays` giữ trong schema dữ liệu nhưng luôn 0. Đổi nhà
  ngay sau xác nhận chi phí; khóa cấp/thiếu tiền hiện lý do.
- Picker: tìm/lọc vùng-phong cách/sắp xếp/lưới-danh sách/yêu thích/gần đây
  (localStorage phía client, không lưu server).
