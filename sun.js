/* Sun position math for the garden planner. Approximate: good to about 30 minutes and a few degrees. */
window.SUN = (() => {
  'use strict';
  const rad = d => d * Math.PI / 180;
  const deg = r => r * 180 / Math.PI;

  // Day of the year (1 to 365) for a 'MM-DD' string.
  function dayOfYear(mmdd) {
    const [m, d] = mmdd.split('-').map(Number);
    return Math.round((Date.UTC(2025, m - 1, d) - Date.UTC(2025, 0, 0)) / 864e5);
  }
  const declination = n => rad(-23.44 * Math.cos(rad(360 / 365 * (n + 10))));
  // Daylight saving time in most of the US: about March 10 to November 2.
  const dstHours = n => (n >= 69 && n < 307 ? 1 : 0);

  // Sun position at a clock time (minutes after midnight).
  // alt: degrees above the horizon. az: compass bearing in degrees, clockwise from north.
  function position(lat, mmdd, minutes) {
    const n = dayOfYear(mmdd), dec = declination(n), phi = rad(lat);
    const H = rad(15 * (minutes / 60 - dstHours(n) - 12));
    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI;
    return { alt: deg(alt), az: (deg(az) + 360) % 360 };
  }

  // Sunrise and sunset as clock minutes, or a string for polar day and night.
  function riseSet(lat, mmdd) {
    const n = dayOfYear(mmdd), c = -Math.tan(rad(lat)) * Math.tan(declination(n));
    if (c >= 1) return 'down';
    if (c <= -1) return 'up';
    const half = deg(Math.acos(c)) / 15, noon = 12 + dstHours(n);
    return [(noon - half) * 60, (noon + half) * 60];
  }

  const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const compassName = az => POINTS[Math.round(az / 45) % 8];

  return { position, riseSet, compassName };
})();
