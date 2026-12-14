import { firebaseConfig } from "./firebase-config.js";

var FB = "https://www.gstatic.com/firebasejs/10.12.2/";

var $ = function(id){ return document.getElementById(id); };
var LS_KEY = "mi-cajon-v1";
var months = {};            // { "2026-11": { id: {t,m,a,n,c,ts,aj} | null } }
var loaded = false, cloud = null;   // cloud = { F, db, uid } con sesión iniciada
var seen = {}, seenReady = false, lastSig = null, MAX = 999999999999;
var lastItems = [], lastTot = {ARS:0, USD:0}, editing = null;
var viewKey = ym(new Date());
var nf0 = new Intl.NumberFormat("es-AR", {maximumFractionDigits:0});
var nf2 = new Intl.NumberFormat("es-AR", {minimumFractionDigits:2, maximumFractionDigits:2});
var nf = { format: function(v){ return (Math.round(v * 100) % 100 === 0 ? nf0 : nf2).format(v); } };
var CATS = { out: ["Nafta", "Supermercado", "Servicios", "Comida", "Salidas", "Otros"], in: ["Sueldo", "Trabajos", "Ventas", "Otros"] };

function pad(n){ return String(n).padStart(2, "0"); }
function ym(d){ return d.getFullYear() + "-" + pad(d.getMonth()+1); }
function dstr(d){ return ym(d) + "-" + pad(d.getDate()); }
function today(){ return dstr(new Date()); }
function keyDate(k){ var p = k.split("-"); return new Date(+p[0], +p[1]-1, 1); }
function shiftKey(k, n){ var d = keyDate(k); return ym(new Date(d.getFullYear(), d.getMonth() + n, 1)); }
function mesLargo(k){ return keyDate(k).toLocaleDateString("es-AR", {month:"long", year:"numeric"}); }
function mesSolo(k){ return keyDate(k).toLocaleDateString("es-AR", {month:"long"}); }
function cap(s){ return s.charAt(0).toLocaleUpperCase("es") + s.slice(1); }
function money(a, m){ return (a < 0 ? "−" : "") + (m === "USD" ? "US$ " : "$ ") + nf.format(Math.abs(a)); }
function parseMonto(s){
  s = String(s).replace(/[\s$]/g, "");
  if (!s) return NaN;
  if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^\d*\.?\d+$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100) / 100;
}
function catKey(c){ return c.trim().toLocaleLowerCase("es"); }
function catName(c){ c = c.trim(); return c ? cap(c) : ""; }
function titulo(x){ return x.aj ? "Ajuste por conteo" : x.n || catName(x.c) || (x.t === "out" ? "Gasto" : "Ingreso"); }
function rawOf(x){ var v = { t:x.t, m:x.m, a:x.a, n:x.n, c:x.c, ts:x.ts }; if (x.aj) v.aj = 1; return v; }
function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function allItems(){
  var out = [];
  Object.keys(months).forEach(function(k){
    var it = months[k] || {};
    Object.keys(it).forEach(function(id){
      var v = it[id];
      if (v && typeof v === "object" && typeof v.a === "number")
        out.push({id:id, key:k, t:v.t === "out" ? "out" : "in", m:v.m === "USD" ? "USD" : "ARS", a:v.a, n:v.n || "", c:v.c || "", ts:v.ts || 0, aj:!!v.aj});
    });
  });
  return out.sort(function(a,b){ return b.ts - a.ts; });
}

/* ---- Búsqueda y vehículos ---- */
function norm(s){
  return String(s || "").toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/([a-z0-9])[-.]([a-z0-9])/g, "$1$2").replace(/[^a-z0-9]+/g, " ").trim();
}
// Marca → modelos. "*" = solo cuenta si además se nombra la marca (palabras comunes o números ambiguos).
// "Etiqueta=alias|alias" para otras formas de escribirlo.
var VEH_MARCAS = {
  "Peugeot":"peugeot|peugot|peugeut", "Citroën":"citroen|citroein", "Renault":"renault|reno", "Fiat":"fiat",
  "Volkswagen":"volkswagen|vw|volks|wolkswagen", "Ford":"ford", "Chevrolet":"chevrolet|chevy|chevrolet", "Toyota":"toyota",
  "Nissan":"nissan|nisan", "Honda":"honda", "Jeep":"jeep", "Hyundai":"hyundai|hiundai", "Kia":"kia", "Chery":"chery",
  "Mercedes-Benz":"mercedes|mercedes benz|benz", "Mitsubishi":"mitsubishi", "Suzuki":"suzuki", "Iveco":"iveco",
  "BMW":"bmw", "Audi":"audi", "Dodge":"dodge", "RAM":"ram", "Subaru":"subaru", "Mazda":"mazda", "Seat":"seat",
  "Alfa Romeo":"alfa romeo", "Land Rover":"land rover", "Lifan":"lifan", "Geely":"geely", "Haval":"haval"
};
var VEH_MODELOS = {
  "Peugeot":"106,205,206,207,208,301,306,307,308,405,406,408,504,505,2008,3008,5008,Partner,Expert,Boxer,RCZ",
  "Citroën":"C3,C3 Aircross,C4,C4 Cactus,C4 Lounge,C5,C-Elysée=celysee|c elysee,Berlingo,Xsara,Xsara Picasso,Picasso,Saxo,Jumper,DS3",
  "Renault":"Clio,Logan,Sandero,Stepway=stepway|sandero stepway,Kangoo,Mégane,Fluence,Duster,Oroch=oroch|duster oroch,Kwid,Symbol,Captur,Koleos,Trafic,*Master,Alaskan,Twingo,Scénic,Laguna,Kardian,9=r9|*9,12=r12|*12,18=r18|*18,19=r19|*19,21=r21|*21",
  "Fiat":"*Uno,Palio,Siena,Grand Siena,Strada,Cronos,Argo,Mobi,*Toro,Fiorino,Duna,*Punto,*Idea,Qubo,Ducato,Pulse,Fastback,*500,*147,*128",
  "Volkswagen":"Gol=gol|gol trend|gol power,Fox,CrossFox=crossfox|cross fox,Suran,Voyage,Saveiro,Vento,Bora,Polo,Virtus,Golf,Passat,Amarok,Tiguan,T-Cross=tcross|t cross,Nivus,Taos,*Up,Senda,Gacel,Sharan,Touareg",
  "Ford":"*Fiesta,Ka,Focus,EcoSport=ecosport|eco sport,Ranger,Mondeo,Escort,Kuga,Territory,Maverick,F-100=f100|f 100,Falcon,Sierra,Transit,Courier,Bronco,Orion",
  "Chevrolet":"Corsa,*Classic,Agile,Onix,Prisma,Cruze,Tracker,*Spin,Astra,Vectra,Meriva,Zafira,Celta,Aveo,Sonic,Cobalt,Montana,S10=s10|s 10,Captiva,Equinox,*Joy,Blazer,Silverado,Monza",
  "Toyota":"Hilux,Corolla,Corolla Cross,Etios,Yaris,SW4=sw4|sw 4,RAV4=rav4|rav 4,Camry,Hiace,Prius",
  "Nissan":"*March,Versa,Sentra,Frontier,Kicks,Tiida,*Note,X-Trail=xtrail|x trail",
  "Honda":"Civic,Fit,*City,HR-V=hrv|hr v,WR-V=wrv|wr v,CR-V=crv|cr v,Accord",
  "Jeep":"Renegade,Compass,Cherokee,Grand Cherokee,Wrangler,Commander",
  "Hyundai":"Tucson,i10,i30,HB20=hb20|hb 20,H1=h1|h 1,*Santa Fe,Creta,Accent",
  "Kia":"Picanto,Sportage,*Rio,Cerato,Sorento,Seltos,*Soul",
  "Chery":"Tiggo,QQ",
  "Mercedes-Benz":"Sprinter,Vito",
  "Mitsubishi":"L200,Outlander,Lancer,Montero",
  "Suzuki":"*Fun,Vitara,Swift",
  "Iveco":"Daily"
};
var VEH_M = [], VEH_B = [];
Object.keys(VEH_MARCAS).forEach(function(b){ VEH_MARCAS[b].split("|").forEach(function(a){ VEH_B.push({b:b, a:" " + a + " "}); }); });
Object.keys(VEH_MODELOS).forEach(function(b){
  VEH_MODELOS[b].split(",").forEach(function(e){
    var p = e.split("="), lab = p[0].replace("*", ""), needs = p[0].charAt(0) === "*";
    var als = p[1] ? p[1].split("|") : [norm(lab)];
    als.forEach(function(a){
      var nb = needs || a.charAt(0) === "*"; a = a.replace("*", "");
      VEH_M.push({b:b, label:b + " " + lab, a:" " + a + " ", needs:nb, numeric:/^\d+$/.test(a)});
    });
  });
});
var vehCache = {};
function vehiculoDe(texto){
  var t = " " + norm(texto) + " ";
  if (t.length < 3) return "";
  if (t in vehCache) return vehCache[t];
  var marcas = {}, primera = null, cand = [];
  VEH_B.forEach(function(m){ var i = t.indexOf(m.a); if (i >= 0) { marcas[m.b] = 1; if (!primera || i < primera.i) primera = {b:m.b, i:i}; } });
  VEH_M.forEach(function(m){ var i = t.indexOf(m.a); if (i >= 0 && (marcas[m.b] || !m.needs)) cand.push({m:m, i:i}); });
  // Si se nombró una marca, ganan sus modelos.
  if (Object.keys(marcas).length && cand.some(function(c){ return marcas[c.m.b]; })) cand = cand.filter(function(c){ return marcas[c.m.b]; });
  // Primero nombres (no números, que pueden ser años); entre nombres, el más largo ("C4 Cactus" antes que "C4"); si no, el primero escrito.
  cand.sort(function(x, y){
    if (x.m.numeric !== y.m.numeric) return x.m.numeric ? 1 : -1;
    if (!x.m.numeric && x.m.a.length !== y.m.a.length) return y.m.a.length - x.m.a.length;
    return x.i - y.i;
  });
  var r = cand.length ? cand[0].m.label : primera ? primera.b + " (sin modelo)" : "";
  vehCache[t] = r;
  return r;
}
function vehiculo(x){ return x.aj ? "" : vehiculoDe(x.n + " " + x.c); }
function coincide(x, q){
  if (x.aj) return false;
  var t = " " + norm(x.n + " " + catName(x.c) + " " + vehiculo(x)) + " ";
  return q.split(" ").every(function(w){ return t.indexOf(w) >= 0; });
}
function buscarQ(){ return norm($("buscar").value); }
function buscar(texto){
  $("buscar").value = texto; render();
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  $("buscar-box").scrollIntoView({behavior: reduce ? "auto" : "smooth", block:"start"});
}
$("buscar").addEventListener("input", function(){ render(); });
$("buscar").addEventListener("keydown", function(ev){ if (ev.key === "Enter") $("buscar").blur(); });

function render(){
  var items = lastItems = allItems(), thisKey = ym(new Date());
  var tot = {ARS:0, USD:0}, r = {inARS:0, inUSD:0, outARS:0, outUSD:0};
  items.forEach(function(x){
    var c = Math.round(x.a * 100);
    tot[x.m] += x.t === "out" ? -c : c;
    if (x.key === viewKey && !x.aj) r[x.t + x.m] += c;
  });
  lastTot = tot;
  ["ARS","USD"].forEach(function(c){
    var e = $("saldo-" + c.toLowerCase());
    e.textContent = loaded ? money(tot[c] / 100, c) : "…";
    e.classList.toggle("neg", tot[c] < 0);
  });
  $("r-in-ars").textContent = money(r.inARS / 100, "ARS");  $("r-in-usd").textContent = money(r.inUSD / 100, "USD");
  $("r-out-ars").textContent = money(r.outARS / 100, "ARS"); $("r-out-usd").textContent = money(r.outUSD / 100, "USD");
  $("mes").textContent = cap(mesLargo(viewKey));
  $("next").disabled = viewKey >= thisKey;
  renderCats(items, "out"); renderCats(items, "in"); renderVeh(items); renderMeses(items, thisKey); renderChips(); conteRefresh(); renderBlue();

  var list = $("lista");
  var delMes = items.filter(function(x){ return x.key === viewKey; });
  var q = buscarQ(), mine = q ? delMes.filter(function(x){ return coincide(x, q); }) : delMes;
  renderBusqueda(q, mine, delMes.length);
  var sig = viewKey + "|" + q + "|" + mine.map(function(x){ return [x.id, x.ts, x.t, x.m, x.a, x.c, x.n].join("~"); }).join(",");
  var rebuild = sig !== lastSig; lastSig = sig;
  if (rebuild) list.textContent = "";
  (rebuild ? mine : []).forEach(function(x){
    var li = el("li", seenReady && !seen[x.id] ? "nuevo" : "");
    var b = el("button", "fila"); b.type = "button"; b.setAttribute("aria-haspopup", "dialog");
    var que = el("span", "que", titulo(x));
    var tipo = x.aj ? "Ajuste" : x.t === "out" ? "Gasto" : "Ingreso";
    var cu = el("span", "cuando", tipo + " · " + new Date(x.ts).toLocaleDateString("es-AR", {weekday:"short", day:"numeric", month:"short"}) + (!x.aj && x.c && x.n ? " · " + catName(x.c) : ""));
    var n = el("span", "num " + x.t, (x.t === "out" ? "− " : "+ ") + money(x.a, x.m));
    var ch = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    ch.setAttribute("viewBox", "0 0 24 24"); ch.setAttribute("aria-hidden", "true"); ch.setAttribute("class", "chev");
    ch.innerHTML = '<path d="M9 5l7 7-7 7"/>';
    b.appendChild(que); b.appendChild(n); b.appendChild(ch); b.appendChild(cu);
    b.addEventListener("click", function(){ openSheet(x); });
    li.appendChild(b); list.appendChild(li);
  });
  if (loaded) { items.forEach(function(x){ seen[x.id] = 1; }); seenReady = true; }
  list.hidden = mine.length === 0;
  $("mov-title").hidden = mine.length === 0;
  $("mov-h").textContent = q ? "Movimientos encontrados" : "Movimientos";
  $("vacio").hidden = mine.length > 0 || (q && delMes.length > 0);
  $("cats-out-title").textContent = "Gastos de " + mesSolo(viewKey) + " por categoría";
  $("cats-in-title").textContent = "Ingresos de " + mesSolo(viewKey) + " por categoría";
  $("cats-veh-title").textContent = "Ventas de " + mesSolo(viewKey) + " por vehículo";
  $("vacio").textContent = items.length === 0
    ? "Acá va a aparecer cada vez que guardes o saques plata. Anotá el primer monto arriba y el total se calcula solo."
    : "No hay movimientos anotados en este mes.";
}

function barRow(name, extra, amount, pct, note, onTap){
  var li = el("li"), box = li;
  if (onTap) { li.className = "tap"; box = el("button", "catrow"); box.type = "button"; box.addEventListener("click", onTap); li.appendChild(box); }
  var nom = el("span", "nom", name + " ");
  if (extra) nom.appendChild(extra);
  var bar = el("span", "bar"), fill = el("i"); fill.style.width = pct + "%"; bar.appendChild(fill);
  box.appendChild(nom); box.appendChild(el("span", "num", amount)); box.appendChild(bar);
  if (note) box.appendChild(el("span", "delta", note));
  return li;
}
function renderBusqueda(q, found, totalMes){
  $("buscar-box").hidden = totalMes === 0 && !q;
  var box = $("busq-res"); box.textContent = ""; box.hidden = !q;
  if (!q) return;
  var s = {inARS:0, inUSD:0, outARS:0, outUSD:0}, n = {in:0, out:0};
  found.forEach(function(x){ s[x.t + x.m] += Math.round(x.a * 100); n[x.t]++; });
  var txt = "«" + $("buscar").value.trim() + "» en " + mesSolo(viewKey) + ": ";
  txt += found.length === 0 ? "no hay movimientos que coincidan." : found.length === 1 ? "1 movimiento." : found.length + " movimientos.";
  box.appendChild(el("p", "total", txt));
  if (found.length) {
    var res = el("div", "resumen");
    [["out", "Gastado", "rout"], ["in", "Cobrado", "rin"]].forEach(function(r){
      if (!n[r[0]]) return;
      var d = el("div", r[2]);
      d.appendChild(el("span", "label", r[1] + (n[r[0]] === 1 ? " · 1 vez" : " · " + n[r[0]] + " veces")));
      ["ARS", "USD"].forEach(function(m){ var v = s[r[0] + m]; if (v) d.appendChild(el("span", "num", money(v / 100, m))); });
      res.appendChild(d);
    });
    box.appendChild(res);
  }
  var b = el("button", "link", "Ver todos los movimientos"); b.type = "button";
  b.addEventListener("click", function(){ $("buscar").value = ""; render(); });
  box.appendChild(b);
}
function renderCats(items, tipo){
  var prevKey = shiftKey(viewKey, -1);
  var by = {ARS:{}, USD:{}}, tot = {ARS:0, USD:0}, prev = {ARS:{}, USD:{}}, prevAny = {ARS:false, USD:false};
  items.forEach(function(x){
    if (x.t !== tipo || x.aj) return;
    var name = catName(x.c) || "Sin categoría", k = catKey(name), c = Math.round(x.a * 100);
    if (x.key === viewKey) {
      if (!by[x.m][k]) by[x.m][k] = {k:k, name:name, sum:0};
      by[x.m][k].sum += c; tot[x.m] += c;
    } else if (x.key === prevKey) { prev[x.m][k] = (prev[x.m][k] || 0) + c; prevAny[x.m] = true; }
  });
  var body = $("cats-" + tipo + "-body"); body.textContent = "";
  ["ARS","USD"].forEach(function(cur){
    if (!tot[cur]) return;
    var ul = el("ul", tipo);
    Object.keys(by[cur]).map(function(k){ return by[cur][k]; })
      .sort(function(a,b){ return b.sum - a.sum; })
      .forEach(function(g){
        var pct = g.sum / tot[cur] * 100, note = "";
        if (prevAny[cur]) {
          var d = g.sum - (prev[cur][g.k] || 0);
          note = !prev[cur][g.k] ? "No figura en " + mesSolo(prevKey)
            : d === 0 ? "Igual que en " + mesSolo(prevKey)
            : money(Math.abs(d) / 100, cur) + (d > 0 ? " más" : " menos") + " que en " + mesSolo(prevKey);
        }
        ul.appendChild(barRow(g.name, el("span", "pct", (pct < 1 ? "<1" : Math.round(pct)) + " %"), money(g.sum / 100, cur), pct, note,
          g.k === "sin categoria" || g.k === "sin categoría" ? null : function(){ buscar(g.name); }));
      });
    body.appendChild(el("p", "total", (cur === "USD" ? "En dólares: " : "En pesos: ") + money(tot[cur] / 100, cur) + " en total"));
    body.appendChild(ul);
  });
  $("cats-" + tipo).hidden = !(tot.ARS || tot.USD);
}
function renderVeh(items){
  var by = {ARS:{}, USD:{}}, tot = {ARS:0, USD:0}, ingresos = 0, sin = 0;
  items.forEach(function(x){
    if (x.key !== viewKey || x.t !== "in" || x.aj) return;
    ingresos++;
    var v = vehiculo(x);
    if (!v) { sin++; return; }
    var c = Math.round(x.a * 100);
    if (!by[x.m][v]) by[x.m][v] = {name:v, sum:0, n:0};
    by[x.m][v].sum += c; by[x.m][v].n++; tot[x.m] += c;
  });
  var body = $("cats-veh-body"); body.textContent = "";
  ["ARS","USD"].forEach(function(cur){
    if (!tot[cur]) return;
    var ul = el("ul", "in"), list = Object.keys(by[cur]).map(function(k){ return by[cur][k]; }).sort(function(a,b){ return b.sum - a.sum; });
    list.forEach(function(g){
      ul.appendChild(barRow(g.name, el("span", "pct", g.n === 1 ? "1 venta" : g.n + " ventas"), money(g.sum / 100, cur), g.sum / list[0].sum * 100, "",
        function(){ buscar(g.name); }));
    });
    body.appendChild(el("p", "total", (cur === "USD" ? "En dólares: " : "En pesos: ") + money(tot[cur] / 100, cur) + " en repuestos con vehículo reconocido"));
    body.appendChild(ul);
  });
  var nota = "La app reconoce marca y modelo en la nota o la categoría de cada ingreso (ej: “Capot Peugeot 208”). Tocá un vehículo para ver sus ventas.";
  if (sin) nota = (sin === 1 ? "1 ingreso de este mes no tiene un vehículo reconocido. " : sin + " ingresos de este mes no tienen un vehículo reconocido. ")
    + "Para que se cuenten, escribí marca y modelo en la nota (ej: “Capot Peugeot 208”).";
  if (body.firstChild && !sin) nota = "Tocá un vehículo para ver cada venta. Se reconoce por la marca y el modelo escritos en la nota.";
  $("cats-veh-nota").textContent = nota;
  $("cats-veh").hidden = ingresos === 0;
}
function renderMeses(items, thisKey){
  var sums = {ARS:{}, USD:{}}, any = {ARS:false, USD:false}, first = thisKey;
  items.forEach(function(x){
    if (x.key < first) first = x.key;
    if (x.t !== "in" || x.aj) return;
    sums[x.m][x.key] = (sums[x.m][x.key] || 0) + Math.round(x.a * 100); any[x.m] = true;
  });
  var keys = [], k = thisKey;
  while (k >= first && keys.length < 12) { keys.push(k); k = shiftKey(k, -1); }
  var body = $("meses-body"); body.textContent = "";
  ["ARS","USD"].forEach(function(cur){
    if (!any[cur]) return;
    var max = 0, best = null, withData = 0;
    keys.forEach(function(k){ var v = sums[cur][k] || 0; if (v > 0) withData++; if (v > max) { max = v; best = k; } });
    if (!max) return;
    var txt = (cur === "USD" ? "En dólares" : "En pesos") + (withData > 1
      ? ", tu mejor mes fue " + mesLargo(best) + " con " + money(max / 100, cur) + "."
      : ": por ahora solo hay ingresos en " + mesLargo(best) + ".");
    body.appendChild(el("p", "total", txt));
    var ul = el("ul", "in");
    keys.forEach(function(k){
      var v = sums[cur][k] || 0;
      var li = barRow(cap(mesLargo(k)), k === best && withData > 1 ? el("span", "best", "Mejor mes") : null, money(v / 100, cur), v / max * 100, "");
      if (!v) li.className = "cero";
      ul.appendChild(li);
    });
    body.appendChild(ul);
  });
  $("meses").hidden = !body.firstChild;
}

var chipSig = null;
function tipoSel(){ return $("tipo-out").checked ? "out" : "in"; }
function markChips(){
  var cur = catKey($("cat").value);
  Array.prototype.forEach.call($("chips").children, function(b){ b.classList.toggle("on", catKey(b.textContent) === cur); });
}
function renderChips(){
  var tipo = tipoSel(), count = {}, names = {};
  lastItems.forEach(function(x){ if (x.t === tipo && !x.aj && x.c.trim()) { var k = catKey(x.c); count[k] = (count[k] || 0) + 1; names[k] = names[k] || catName(x.c); } });
  CATS[tipo].forEach(function(c){ var k = catKey(c); if (!names[k]) { names[k] = c; count[k] = 0; } });
  var list = Object.keys(names).sort(function(a,b){ return count[b] - count[a]; }).slice(0, 8).map(function(k){ return names[k]; });
  var sig = tipo + "|" + list.join("|");
  if (sig !== chipSig) {
    chipSig = sig;
    var box = $("chips"); box.textContent = "";
    list.forEach(function(name){
      var b = el("button", "", name); b.type = "button";
      b.addEventListener("click", function(){ $("cat").value = name; markChips(); });
      box.appendChild(b);
    });
  }
  markChips();
}
$("cat").addEventListener("input", markChips);

function fail(msg){ var e = $("error"); e.textContent = msg; e.hidden = false; }
function saveLocal(){ try { localStorage.setItem(LS_KEY, JSON.stringify(months)); } catch(e){} }
function write(key, id, value){
  var copy = Object.assign({}, months[key] || {}); copy[id] = value; months[key] = copy;
  render();
  if (!cloud) { saveLocal(); return; }
  var body = {items:{}}; body.items[id] = value === null ? cloud.F.deleteField() : value;
  // Sin await: Firestore guarda en el dispositivo al instante y sincroniza cuando hay conexión.
  cloud.F.setDoc(cloud.F.doc(cloud.db, "users", cloud.uid, "meses", key), body, {merge:true}).catch(function(){
    fail("No se pudo guardar el último cambio. Revisá la conexión y probá de nuevo.");
  });
}
function newId(ts){ return ts.toString(36) + Math.random().toString(36).slice(2,6); }

/* ---- Anotar / editar ---- */
function refreshBtn(){
  var a = parseMonto($("monto").value), out = tipoSel() === "out", m = $("mon-usd").checked ? "USD" : "ARS";
  var b = $("guardar"), f = $("fecha").value;
  b.classList.toggle("out", out);
  $("monto-pre").textContent = m === "USD" ? "US$" : "$";
  $("monto-pre").className = "pre " + (out ? "out" : "in");
  $("cat-label").textContent = out ? "Categoría del gasto" : "Categoría del ingreso";
  $("cat").placeholder = out ? "Ej: Nafta" : "Ej: Sueldo";
  renderChips();
  b.disabled = true;
  if (!(a > 0) || a > MAX) { b.textContent = a > MAX ? "Ese monto es demasiado grande" : $("monto").value.trim() ? "Ese monto no es válido" : "Escribí un monto"; return; }
  if (f && f > today()) { b.textContent = "La fecha no puede ser futura"; return; }
  b.disabled = false;
  b.textContent = editing ? "Guardar cambios" : ("Anotar " + (out ? "gasto de " : "ingreso de ") + money(a, m)).replace(/\$ /g, "$\u00a0");
}
function resetForm(){
  $("monto").value = ""; $("nota").value = ""; $("cat").value = "";
  $("fecha").value = today(); $("fecha").max = today();
}
function startEdit(x){
  editing = x;
  $("sheet-edit").appendChild($("form")); $("sheet-ver").hidden = true; $("sheet-edit").hidden = false;
  $("sheet-title").textContent = "Editar movimiento";
  $(x.t === "out" ? "tipo-out" : "tipo-in").checked = true;
  $(x.m === "USD" ? "mon-usd" : "mon-ars").checked = true;
  $("monto").value = nf.format(x.a); $("cat").value = catName(x.c); $("nota").value = x.n;
  $("fecha").max = today(); $("fecha").value = dstr(new Date(x.ts));
  $("cancelar").hidden = false; $("error").hidden = true;
  refreshBtn();
}
function stopEdit(){
  var was = editing;
  editing = null; $("cancelar").hidden = true;
  if (was) { $("anotar").appendChild($("form")); resetForm(); refreshBtn(); }
}
$("cancelar").addEventListener("click", closeSheet);

/* ---- Detalle de un movimiento (hoja que sube desde abajo) ---- */
var sheetItem = null;
function openSheet(x){
  sheetItem = x;
  $("sheet-title").textContent = "Detalle del movimiento";
  $("sheet-ver").hidden = false; $("sheet-edit").hidden = true;
  var tag = $("det-tag"); tag.textContent = x.aj ? "Ajuste" : x.t === "out" ? "− Gasto" : "+ Ingreso"; tag.className = "tag " + x.t;
  var mo = $("det-monto"); mo.textContent = (x.t === "out" ? "− " : "+ ") + money(x.a, x.m); mo.className = "num det-monto " + x.t;
  var dl = $("det-dl"); dl.textContent = "";
  var f = new Date(x.ts).toLocaleDateString("es-AR", {weekday:"long", day:"numeric", month:"long", year:"numeric"});
  [["Moneda", x.m === "USD" ? "Dólares" : "Pesos"], ["Categoría", x.aj ? "" : catName(x.c)], ["Nota", x.n], ["Vehículo", vehiculo(x)], ["Fecha", cap(f)]].forEach(function(r){
    if (!r[1]) return;
    var d = el("div"); d.appendChild(el("dt", "", r[0])); d.appendChild(el("dd", "", r[1])); dl.appendChild(d);
  });
  $("det-editar").hidden = x.aj; $("det-aj").hidden = !x.aj;
  $("det-acc").hidden = false; $("det-conf").hidden = true;
  var s = $("sheet");
  if (!s.open) { if (s.showModal) s.showModal(); else s.setAttribute("open", ""); }
}
function closeSheet(){ var s = $("sheet"); if (s.open) { if (s.close) s.close(); else s.removeAttribute("open"); } sheetClosed(); }
function sheetClosed(){ stopEdit(); sheetItem = null; }
$("sheet").addEventListener("close", sheetClosed);
$("sheet").addEventListener("click", function(ev){ if (ev.target === $("sheet")) closeSheet(); });   // tocar afuera cierra
$("sheet-x").addEventListener("click", closeSheet);
$("det-editar").addEventListener("click", function(){ if (sheetItem) startEdit(sheetItem); });
$("det-borrar").addEventListener("click", function(){ $("det-acc").hidden = true; $("det-conf").hidden = false; });
$("det-no").addEventListener("click", function(){ $("det-acc").hidden = false; $("det-conf").hidden = true; });
$("det-si").addEventListener("click", function(){
  var x = sheetItem; if (!x) return;
  closeSheet();
  write(x.key, x.id, null);
  toast("Borraste " + (x.t === "out" ? "un gasto" : "un ingreso") + " de " + money(x.a, x.m) + ".", function(){ write(x.key, x.id, rawOf(x)); });
});

/* ---- Aviso con "Deshacer" ---- */
var toastTimer = null, toastUndo = null;
function toast(msg, undo){
  var t = $("toast");
  $("toast-txt").textContent = msg.replace(/\$ /g, "$\u00a0");
  toastUndo = undo || null; $("toast-undo").hidden = !undo;
  t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(function(){ t.hidden = true; toastUndo = null; }, 7000);
}
$("toast-undo").addEventListener("click", function(){
  var u = toastUndo; toastUndo = null; clearTimeout(toastTimer); $("toast").hidden = true;
  if (u) { u(); toast("Listo, se deshizo el cambio."); }
});

/* ---- Puntos de miles mientras se escribe ---- */
function liveMonto(input){
  input.addEventListener("beforeinput", function(){ input.dataset.prev = input.value; });
  input.addEventListener("input", function(ev){
    var v = input.value, pos = input.selectionStart == null ? v.length : input.selectionStart, prev = input.dataset.prev || "";
    var type = ev.inputType || "";
    if (/^insertFrom(Paste|Drop)/.test(type)) {
      var n = parseMonto(v);
      if (n >= 0) { input.value = nf.format(n); return; }
    }
    // Lo que el usuario escribe como "." es la coma decimal: los puntos los pone la app.
    if (ev.data === "." || ev.data === ",") { v = v.slice(0, pos - 1) + "," + v.slice(pos); }
    // Si borró solo un punto de miles, borrar también el número que estaba antes.
    if (type === "deleteContentBackward" && v.replace(/\./g, "") === prev.replace(/\./g, "") && pos > 0) {
      v = v.slice(0, pos - 1) + v.slice(pos); pos--;
    }
    var sig = 0;
    for (var i = 0; i < pos; i++) if (/[\d,]/.test(v[i])) sig++;
    var clean = "", coma = false;
    for (i = 0; i < v.length; i++) {
      var c = v[i];
      if (/\d/.test(c)) clean += c;
      else if (c === "," && !coma) { coma = true; clean += c; }
    }
    var parts = clean.split(","), ent = parts[0].replace(/^0+(?=\d)/, "").slice(0, 12), dec = coma ? (parts[1] || "").slice(0, 2) : null;
    if (coma && ent === "") ent = "0";
    var out = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (dec !== null ? "," + dec : "");
    // Volver a poner el cursor después de la misma cantidad de números.
    var p = 0, cnt = 0;
    if (coma && parts[0] === "" && sig > 0) sig++;   // se agregó un "0" delante de la coma
    while (p < out.length && cnt < sig) { if (/[\d,]/.test(out[p])) cnt++; p++; }
    if (out !== input.value) {
      input.value = out;
      try { input.setSelectionRange(p, p); } catch(e){}
    }
  });
}
["monto", "c-ars", "c-usd"].forEach(function(id){ liveMonto($(id)); });
$("form").addEventListener("input", refreshBtn);
$("form").addEventListener("change", refreshBtn);
$("form").addEventListener("submit", function(ev){
  ev.preventDefault();
  var a = parseMonto($("monto").value), f = $("fecha").value || today();
  if (!(a > 0) || a > MAX || f > today()) return;
  $("error").hidden = true;
  var ts;
  if (editing && dstr(new Date(editing.ts)) === f) ts = editing.ts;
  else if (f === today()) ts = Date.now();
  else { var p = f.split("-"); ts = new Date(+p[0], +p[1]-1, +p[2], 12).getTime(); }
  var key = ym(new Date(ts)), id = editing ? editing.id : newId(Date.now());
  var value = { t: tipoSel(), m: $("mon-usd").checked ? "USD" : "ARS", a: a, n: $("nota").value.trim(), c: catName($("cat").value), ts: ts };
  var before = editing ? rawOf(editing) : null, beforeKey = editing ? editing.key : null;
  if (editing && editing.key !== key) write(editing.key, id, null);
  viewKey = key;
  write(key, id, value);
  if (before) {
    closeSheet();
    toast("Cambios guardados.", function(){ if (beforeKey !== key) write(key, id, null); write(beforeKey, id, before); viewKey = beforeKey; render(); });
  } else {
    resetForm(); refreshBtn();
    toast("Anotaste " + (value.t === "out" ? "un gasto" : "un ingreso") + " de " + money(value.a, value.m) + ".", function(){ write(key, id, null); });
  }
});
function shift(n){ viewKey = shiftKey(viewKey, n); render(); }
$("prev").addEventListener("click", function(){ shift(-1); });
$("next").addEventListener("click", function(){ if (viewKey < ym(new Date())) shift(1); });

/* ---- Conté la caja ---- */
function conteDiffs(){
  var out = [];
  [["ARS","c-ars","pesos"],["USD","c-usd","dólares"]].forEach(function(q){
    var raw = $(q[1]).value.trim();
    if (!raw) return;
    var v = parseMonto(raw);
    out.push({ m:q[0], nombre:q[2], bad: !(v >= 0) || v > MAX, d: Math.round(v * 100) - lastTot[q[0]] });
  });
  return out;
}
function conteRefresh(){
  if ($("conte").hidden) return;
  var ds = conteDiffs(), bad = ds.some(function(x){ return x.bad; });
  var lines = ds.map(function(x){
    if (x.bad) return "El monto en " + x.nombre + " no es válido.";
    if (x.d === 0) return "En " + x.nombre + " coincide con lo anotado.";
    return "En " + x.nombre + (x.d > 0 ? " hay " : " faltan ") + money(Math.abs(x.d) / 100, x.m) + (x.d > 0 ? " más que lo anotado." : " respecto de lo anotado.");
  });
  var p = $("conte-prev"); p.textContent = lines.join(" "); p.hidden = !lines.length;
  p.classList.toggle("warn", bad);
  $("conte-ok").disabled = !loaded || bad || !ds.some(function(x){ return x.d !== 0; });
}
function conteToggle(open){
  $("conte").hidden = !open; $("conte-btn").hidden = open;
  $("conte-btn").setAttribute("aria-expanded", String(open));
  if (open) { $("c-ars").value = ""; $("c-usd").value = ""; conteRefresh(); }
}
$("conte-btn").addEventListener("click", function(){ conteToggle(true); });
$("conte-cancel").addEventListener("click", function(){ conteToggle(false); });
$("conte").addEventListener("input", conteRefresh);
$("conte").addEventListener("submit", function(ev){
  ev.preventDefault();
  var ds = conteDiffs();
  if (!loaded || ds.some(function(x){ return x.bad; })) return;
  var ts = Date.now(), key = ym(new Date(ts));
  ds.forEach(function(x, i){
    if (x.d) write(key, newId(ts + i), { t: x.d > 0 ? "in" : "out", m: x.m, a: Math.abs(x.d) / 100, n: "", c: "", ts: ts + i, aj: 1 });
  });
  viewKey = key; conteToggle(false); render();
});

/* ---- Cotización del dólar blue ---- */
var BLUE_KEY = "mi-cajon-blue", blue = null, blueAt = 0;
try { blue = JSON.parse(localStorage.getItem(BLUE_KEY) || "null"); } catch(e){ blue = null; }
function renderBlue(){
  var ok = blue && blue.c > 0 && blue.v > 0;
  $("blue").hidden = !ok;
  if (!ok) return;
  $("blue-compra").textContent = money(blue.c, "ARS");
  $("blue-venta").textContent = money(blue.v, "ARS");
  var d = new Date(blue.f), hoy = dstr(d) === today();
  $("blue-cuando").textContent = blue.src + " · " + (isNaN(d) ? "sin fecha"
    : (hoy ? "hoy " : d.toLocaleDateString("es-AR", {day:"numeric", month:"short"}) + " ") + d.toLocaleTimeString("es-AR", {hour:"2-digit", minute:"2-digit", hour12:false}));
  var usd = lastTot.USD, t = $("blue-total");
  t.hidden = !(loaded && usd > 0);
  if (!t.hidden) {
    var enPesos = Math.round(usd * blue.c);   // centavos de peso, al valor de compra
    t.textContent = ("Tus " + money(usd / 100, "USD") + " equivalen a " + money(Math.round(enPesos / 100), "ARS")
      + " al valor de compra. Todo junto: " + money(Math.round((lastTot.ARS + enPesos) / 100), "ARS") + ".").replace(/\$ /g, "$\u00a0");
  }
}
function fetchBlue(){
  blueAt = Date.now();
  function get(url, pick, src){
    return fetch(url, {cache:"no-store"}).then(function(r){ if (!r.ok) throw 0; return r.json(); }).then(function(j){
      var q = pick(j); q.src = src;
      if (!(q.c > 0) || !(q.v > 0)) throw 0;
      return q;
    });
  }
  get("https://dolarapi.com/v1/dolares/blue", function(j){ return {c:+j.compra, v:+j.venta, f:Date.parse(j.fechaActualizacion)}; }, "DolarApi")
    .catch(function(){
      return get("https://api.bluelytics.com.ar/v2/latest", function(j){ return {c:+j.blue.value_buy, v:+j.blue.value_sell, f:Date.parse(j.last_update)}; }, "Bluelytics");
    })
    .then(function(q){
      blue = q; try { localStorage.setItem(BLUE_KEY, JSON.stringify(q)); } catch(e){}
      renderBlue();
    }, function(){ /* sin conexión: queda la última cotización guardada, con su fecha */ });
}
document.addEventListener("visibilitychange", function(){
  if (document.visibilityState === "visible" && Date.now() - blueAt > 15 * 60000) fetchBlue();
});

/* ---- Copia de seguridad ---- */
function copiaMsg(t, warn){ var p = $("copia-msg"); p.textContent = t; p.hidden = false; p.classList.toggle("warn", !!warn); }
function limpio(){
  var out = {};
  Object.keys(months).forEach(function(k){
    var it = months[k] || {}, o = {};
    Object.keys(it).forEach(function(id){ var v = it[id]; if (v && typeof v === "object" && typeof v.a === "number") o[id] = v; });
    if (Object.keys(o).length) out[k] = o;
  });
  return out;
}
function importToggle(open){
  $("importar").hidden = !open; $("importar-btn").setAttribute("aria-expanded", String(open));
  if (open) $("importar-txt").value = "";
}
$("exportar").addEventListener("click", function(){
  var txt = JSON.stringify(limpio());
  navigator.clipboard.writeText(txt).then(function(){
    copiaMsg("Copia copiada. Pegala en un lugar seguro (por ejemplo, un mail a vos mismo).");
  }, function(){
    importToggle(true); $("importar-txt").value = txt; $("importar-txt").select();
    copiaMsg("No se pudo copiar solo: seleccioná el texto de abajo y copialo a mano.", true);
  });
});
$("importar-btn").addEventListener("click", function(){ importToggle($("importar").hidden); });
$("importar-cancel").addEventListener("click", function(){ importToggle(false); });
$("importar").addEventListener("submit", function(ev){
  ev.preventDefault();
  var data, n = 0;
  try { data = JSON.parse($("importar-txt").value); } catch(e){ data = null; }
  if (!data || typeof data !== "object" || Array.isArray(data)) { copiaMsg("Ese texto no es una copia válida de Mi Cajón.", true); return; }
  Object.keys(data).forEach(function(k){
    var it = data[k];
    if (!/^\d{4}-\d{2}$/.test(k) || !it || typeof it !== "object") return;
    Object.keys(it).forEach(function(id){
      var v = it[id];
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !v || typeof v !== "object" || !(v.a > 0) || v.a > MAX) return;
      write(k, id, { t: v.t === "out" ? "out" : "in", m: v.m === "USD" ? "USD" : "ARS", a: Math.round(v.a * 100) / 100,
        n: String(v.n || "").slice(0, 80), c: String(v.c || "").slice(0, 30), ts: +v.ts || Date.now(), aj: v.aj ? 1 : 0 });
      n++;
    });
  });
  if (!n) { copiaMsg("La copia no tenía movimientos para importar.", true); return; }
  importToggle(false);
  copiaMsg(n === 1 ? "Se importó 1 movimiento." : "Se importaron " + n + " movimientos.");
});

/* ---- Modo local (sin Firebase configurado) ---- */
function useLocal(msg){
  try { months = JSON.parse(localStorage.getItem(LS_KEY) || "{}") || {}; } catch(e){ months = {}; }
  loaded = true; cloud = null;
  $("estado").textContent = msg;
  $("cuenta-mail").textContent = "Sin cuenta: los datos están solo en este dispositivo.";
  $("login").hidden = true; $("app").hidden = false;
  render();
}

/* ---- Cuenta y sincronización (Firebase) ---- */
var AUTH_ERR = {
  "auth/invalid-credential": "Email o contraseña incorrectos.",
  "auth/wrong-password": "Email o contraseña incorrectos.",
  "auth/user-not-found": "No hay una cuenta con ese email. Tocá “Crear cuenta nueva”.",
  "auth/email-already-in-use": "Ya hay una cuenta con ese email. Tocá “Entrar”.",
  "auth/weak-password": "La contraseña necesita al menos 6 caracteres.",
  "auth/invalid-email": "Ese email no es válido.",
  "auth/missing-password": "Escribí la contraseña.",
  "auth/too-many-requests": "Demasiados intentos. Esperá unos minutos y probá de nuevo.",
  "auth/network-request-failed": "No hay conexión. Revisala y probá de nuevo.",
  "auth/operation-not-allowed": "Ese método de ingreso no está activado en Firebase.",
  "auth/unauthorized-domain": "Esta dirección no está autorizada en Firebase (Authentication → Settings → Authorized domains)."
};
function loginErr(e){
  var p = $("login-err");
  if (!e) { p.hidden = true; return; }
  if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
  p.classList.add("warn");
  p.textContent = AUTH_ERR[e.code] || "No se pudo entrar (" + (e.code || "error") + ").";
  p.hidden = false;
}
async function start(){
  resetForm(); refreshBtn(); render(); fetchBlue();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function(){});
  if (!firebaseConfig || !firebaseConfig.apiKey) {
    useLocal("Modo de prueba: falta conectar Firebase, así que los datos quedan solo en este dispositivo.");
    return;
  }
  var mods;
  try {
    mods = await Promise.all([import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-firestore.js")]);
  } catch(e) {
    useLocal("No se pudo cargar la conexión con tu cuenta. Revisá internet y volvé a abrir la app.");
    $("cuenta-mail").textContent = "Sin conexión con tu cuenta.";
    return;
  }
  var A = mods[1], F = mods[2], app = mods[0].initializeApp(firebaseConfig), auth = A.getAuth(app), db;
  try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch(e) { db = F.getFirestore(app); }
  var unsub = null;

  $("app").hidden = true;
  A.onAuthStateChanged(auth, function(user){
    if (unsub) { unsub(); unsub = null; }
    months = {}; loaded = false; lastSig = null; seen = {}; seenReady = false;
    if (!user) {
      cloud = null; $("app").hidden = true; $("login").hidden = false; $("salir").hidden = true;
      return;
    }
    cloud = { F: F, db: db, uid: user.uid };
    $("login").hidden = true; $("app").hidden = false; $("salir").hidden = false; loginErr(null);
    $("cuenta-mail").textContent = "Sesión iniciada como " + (user.email || "tu cuenta") + ".";
    $("estado").textContent = "Cargando tus movimientos…";
    render();
    unsub = F.onSnapshot(F.collection(db, "users", user.uid, "meses"), { includeMetadataChanges: true }, function(snap){
      var next = {};
      snap.forEach(function(d){ next[d.id] = (d.data() || {}).items || {}; });
      months = next; loaded = true;
      $("estado").textContent = snap.metadata.fromCache
        ? "Sin conexión: lo que anotes se guarda acá y se sincroniza al volver internet."
        : snap.metadata.hasPendingWrites ? "Guardando…" : "Sincronizado con tu cuenta.";
      render();
    }, function(e){
      $("estado").textContent = e && e.code === "permission-denied"
        ? "Tu cuenta no tiene permiso para leer los datos. Revisá las reglas de Firestore."
        : "No se pudieron leer tus datos. Revisá la conexión y volvé a abrir la app.";
    });
  });

  $("g-btn").addEventListener("click", function(){
    loginErr(null);
    A.signInWithPopup(auth, new A.GoogleAuthProvider()).catch(function(e){
      if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment"))
        return A.signInWithRedirect(auth, new A.GoogleAuthProvider());
      loginErr(e);
    });
  });
  $("login-form").addEventListener("submit", function(ev){
    ev.preventDefault(); loginErr(null);
    A.signInWithEmailAndPassword(auth, $("email").value.trim(), $("pass").value).catch(loginErr);
  });
  $("crear").addEventListener("click", function(){
    loginErr(null);
    A.createUserWithEmailAndPassword(auth, $("email").value.trim(), $("pass").value).catch(loginErr);
  });
  $("olvide").addEventListener("click", function(){
    var mail = $("email").value.trim();
    if (!mail) { loginErr({code:"auth/invalid-email"}); return; }
    A.sendPasswordResetEmail(auth, mail).then(function(){
      var p = $("login-err"); p.classList.remove("warn");
      p.textContent = "Si hay una cuenta con ese email, te llegó un mensaje para cambiar la contraseña."; p.hidden = false;
    }, loginErr);
  });
  $("salir").addEventListener("click", function(){ A.signOut(auth); });
}
start();
