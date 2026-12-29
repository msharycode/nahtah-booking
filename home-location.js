let homePoint = null;
let homeMap;
let homeMarker;
let leafletReady;
let requestedLocationAutomatically = false;
const mapStart = [24.592,46.651];

function googlePin(point) {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(point.join(","));
}
function locationMessage(message, error = false) {
  const status = $("home-location-status");
  status.textContent = message;
  status.classList.toggle("location-error",error);
}
function setHomePoint(lat,lng,moveMap = false) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) return false;
  homePoint = [Number(lat.toFixed(6)),Number(lng.toFixed(6))];
  if (homeMap) {
    if (!homeMarker) homeMarker = L.circleMarker(homePoint,{radius:9,color:"#fff",weight:3,fillColor:"#1f624b",fillOpacity:1}).addTo(homeMap);
    homeMarker.setLatLng(homePoint);
    if (moveMap) homeMap.setView(homePoint,17);
  }
  const link = $("open-home-pin");
  link.href = googlePin(homePoint);
  link.hidden = false;
  locationMessage("تم تثبيت الموقع.");
  renderSummary();
  return true;
}
function loadLeaflet() {
  if (leafletReady) return leafletReady;
  const prefix = "https://unpkg.com/leaflet@1.9.4/dist/leaflet";
  const css = document.createElement("link");
  Object.assign(css,{rel:"stylesheet",href:prefix+".css",crossOrigin:"anonymous",integrity:"sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="});
  const script = document.createElement("script");
  Object.assign(script,{src:prefix+".js",crossOrigin:"anonymous",integrity:"sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="});
  const loaded = element => new Promise((resolve,reject) => {
    element.addEventListener("load",resolve,{once:true});
    element.addEventListener("error",reject,{once:true});
    document.head.appendChild(element);
  });
  leafletReady = Promise.all([loaded(css),loaded(script)]);
  return leafletReady;
}
async function showHomeMap() {
  if (!home() || homeMap) {
    if (home() && homeMap) homeMap.invalidateSize();
    return;
  }
  const view = $("home-map");
  try {
    await loadLeaflet();
    if (!home() || homeMap) return;
    const start = homePoint || mapStart;
    homeMap = L.map(view,{scrollWheelZoom:false,minZoom:11,maxZoom:19}).setView(start,homePoint ? 17 : 12);
    view.setAttribute("dir","ltr");
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).on("tileerror",() => {
      if (!homePoint && !$("locate-home").disabled) locationMessage("إذا ما ظهرت الخريطة، استخدم موقعك أو أدخل الإحداثيات.");
    }).addTo(homeMap);
    homeMap.on("click",({latlng}) => setHomePoint(latlng.lat,latlng.wrap().lng));
    $("set-map-center").hidden = false;
    if (homePoint) setHomePoint(...homePoint);
  } catch {
    view.hidden = true;
    if (!homePoint && !$("locate-home").disabled) locationMessage("الخريطة غير متاحة الآن. استخدم موقعك أو أدخل الإحداثيات.",true);
  }
}
function locateHomeAutomatically() {
  if (homePoint || requestedLocationAutomatically) return;
  requestedLocationAutomatically = true;
  locateHome();
}
function locateHome() {
  if (!navigator.geolocation) {
    locationMessage("تحديد الموقع غير متاح. اختر نقطة في الخريطة أو أدخل الإحداثيات.",true);
    return;
  }
  const button = $("locate-home");
  const previousPoint = homePoint;
  button.disabled = true;
  locationMessage("جاري تحديد موقعك…");
  navigator.geolocation.getCurrentPosition(({coords}) => {
    button.disabled = false;
    if (home() && homePoint === previousPoint) setHomePoint(coords.latitude,coords.longitude,true);
  },() => {
    button.disabled = false;
    if (home() && homePoint === previousPoint) locationMessage("تعذّر تحديد موقعك تلقائيًا. اسمح بالموقع أو حدّده على الخريطة.",true);
  },{enableHighAccuracy:true,timeout:10000,maximumAge:0});
}
function setCoordinateInput() {
  const raw = $("home-coordinates").value.trim().replace(/،/g,",");
  const match = raw.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match || !setHomePoint(Number(match[1]),Number(match[2]),true)) {
    locationMessage("أدخل خط العرض والطول مفصولين بفاصلة.",true);
    $("home-coordinates").focus();
  }
}
