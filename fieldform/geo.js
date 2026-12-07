// fieldform/geo.js: is a visit's GPS point in the county the officer chose, and in Liberia at all?
// One copy of the check for the NIIS Field app (built into public/field/geo.js by fieldform/app/build.js) and for
// the server (field/geo.js), so the officer and the supervisor see the same warning.
//
// The county outlines are public/liberia-counties.js: real geoBoundaries ADM1 geometry (CC BY 3.0 IGO), simplified
// and drawn in a 760 x 900 map frame (docs/ASSUMPTIONS.md). The frame is a straight fit of Liberia's extent in that
// outline; the fit was checked against the 15 county capitals: each lands in its own county, or within 0.2 km of it
// where the simplified coastline cuts a corner (Monrovia). So the check allows 5 km before it warns, and it only
// ever warns: the officer can keep the location after checking it.
'use strict';
function makeGeo(counties) {
  const W = -11.4925, E = -7.3692, S = 4.3533, N = 8.5519; // Liberia's extent in the outline (degrees)
  const KM = 1.605; // map units per kilometre at Liberia's latitude
  const NEAR_COUNTY = 5, NEAR_LIBERIA = 10; // km allowed outside an outline before the check warns
  const xy = (lat, lon) => [14 + (lon - W) * 732 / (E - W), 75.7 + (N - lat) * 748.6 / (N - S)];
  const polys = counties.map((c) => ({
    name: c.name,
    rings: String(c.d).split(/(?=M)/).map((part) => [...part.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]])).filter((r) => r.length > 2),
  }));
  const inRing = (p, r) => {
    let inside = false;
    for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
      const [xa, ya] = r[a], [xb, yb] = r[b];
      if ((ya > p[1]) !== (yb > p[1]) && p[0] < (xb - xa) * (p[1] - ya) / (yb - ya) + xa) inside = !inside;
    }
    return inside;
  };
  const segment = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  // kilometres from the point to the county (0 inside it)
  const km = (p, poly) => {
    if (poly.rings.reduce((n, r) => n !== inRing(p, r), false)) return 0;
    let d = Infinity;
    poly.rings.forEach((r) => r.forEach((a, i) => { d = Math.min(d, segment(p, a, r[(i + 1) % r.length])); }));
    return d / KM;
  };
  function where(lat, lon) {
    const p = xy(lat, lon);
    return polys.map((poly) => ({ county: poly.name, km: km(p, poly) })).sort((a, b) => a.km - b.km);
  }
  // the warning for a location, or '' when it is where it should be
  function check(county, loc) {
    if (!loc || typeof loc.lat !== 'number' || typeof loc.lon !== 'number') return '';
    const near = where(loc.lat, loc.lon), first = near[0];
    if (first.km > NEAR_LIBERIA) return 'This location is about ' + Math.round(first.km) + ' km outside Liberia. Find the location again outside, away from buildings, or check the tablet’s location setting.';
    const mine = county && near.find((x) => x.county === county);
    if (mine && mine.km > NEAR_COUNTY) {
      return 'This location is about ' + Math.round(mine.km) + ' km outside ' + county + ', ' + (first.km === 0 ? 'in ' : 'near ') + first.county + '. Check the county (the first question), or find the location again.';
    }
    return '';
  }
  return { where, check };
}
if (typeof module === 'object' && module.exports) module.exports = makeGeo;
