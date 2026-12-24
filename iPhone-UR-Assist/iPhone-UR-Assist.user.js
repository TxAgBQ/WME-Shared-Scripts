// ==UserScript==
// @name         iPhone UR Assist
// @namespace    https://github.com/TxAgBQ
// @version      2026.12.23.06
// @description  Your UR-MP list on the iPhone with UR Assist icons, hide filters, flags and notes. Tap the target to open a UR.
// @author       TxAgBQ
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @run-at       document-end
// @grant        GM.xmlHttpRequest
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @updateURL    https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/iPhone-UR-Assist/iPhone-UR-Assist.user.js
// @downloadURL  https://raw.githubusercontent.com/TxAgBQ/WME-Shared-Scripts/main/iPhone-UR-Assist/iPhone-UR-Assist.user.js
// ==/UserScript==

// Open https://www.waze.com/editor?env=usa&iphoneur=1 in Safari (bookmark it). The list covers WME.
(function () {
  'use strict';
  const VERSION = '2026.12.23.06';
  const q = new URLSearchParams(location.search);
  if (q.get('iphoneur') !== '1' || document.getElementById('iua')) return;

  const ICONS = {
    priority: '<svg viewBox="0 0 16 16"><rect x="6.5" y="1.2" width="3" height="9.3" rx="1.3" fill="#d32f2f"/><circle cx="8" cy="13.5" r="1.7" fill="#d32f2f"/></svg>',
    blacklist: '<svg viewBox="0 0 16 16"><path d="M8 1.3L15.2 14.2H.8z" fill="#111" stroke="#111" stroke-width="1" stroke-linejoin="round"/><rect x="7.15" y="5.3" width="1.7" height="5" rx=".7" fill="#fff"/><circle cx="8" cy="12.2" r=".95" fill="#fff"/></svg>',
    mapwork: '<svg viewBox="0 0 16 16"><rect x="3.3" y="3.3" width="9.4" height="9.4" rx="1" transform="rotate(45 8 8)" fill="#f28c00" stroke="#222" stroke-width="1"/></svg>',
    closure: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="#d32f2f"/><rect x="3.6" y="6.8" width="8.8" height="2.4" fill="#fff"/></svg>',
    maybeclosure: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="#ffa000"/><rect x="3.6" y="6.8" width="8.8" height="2.4" fill="#fff"/></svg>',
    trafficlight: '<svg viewBox="0 0 16 16"><rect x="4.2" y="0.8" width="7.6" height="14.4" rx="2" fill="#222" stroke="#000" stroke-width="0.6"/><circle cx="8" cy="4" r="1.9" fill="#e53935"/><circle cx="8" cy="8" r="1.9" fill="#fbc02d"/><circle cx="8" cy="12" r="1.9" fill="#43a047"/></svg>',
    speedlimit: '<svg viewBox="0 0 16 16"><rect x="2.6" y=".7" width="10.8" height="14.6" rx="1.6" fill="#fff" stroke="#111" stroke-width="1.1"/><rect x="3.5" y="1.6" width="9" height="12.8" rx="1" fill="none" stroke="#111" stroke-width=".5"/><text x="8" y="5" font-family="Arial,sans-serif" font-size="2.35" font-weight="700" text-anchor="middle" fill="#111">SPEED</text><text x="8" y="7.6" font-family="Arial,sans-serif" font-size="2.35" font-weight="700" text-anchor="middle" fill="#111">LIMIT</text><text x="8" y="13" font-family="Arial,sans-serif" font-size="5.6" font-weight="700" text-anchor="middle" fill="#111">30</text></svg>',
    missingroad: '<svg viewBox="0 0 16 16"><circle cx="11.6" cy="10.8" r="3.6" fill="#3c3733" stroke="#231f20" stroke-width="1"/><circle cx="11.6" cy="10.8" r="2.05" fill="#e09112"/><path d="M4.4 5.3H3.1c-.5 0-.8-.3-.8-.8" fill="none" stroke="#231f20" stroke-width="1.1" stroke-linecap="round"/><rect x="4.6" y="2.2" width="5.4" height="6.4" rx="1" fill="#f6b426" stroke="#231f20" stroke-width="1"/><rect x="5.9" y="3.3" width="2.8" height="3.5" rx=".45" fill="#e0f2fe" stroke="#231f20" stroke-width=".65"/><path d="M2.1 8.8c0-1.2.9-2.1 2.2-2.1h4.8l2.5 2.1v2.6H2.1z" fill="#f6b426" stroke="#231f20" stroke-width="1" stroke-linejoin="round"/><circle cx="3.2" cy="9.2" r=".85" fill="#b91c1c"/><rect x="6.9" y="9.9" width="4.8" height="1.8" rx=".7" fill="#f6b426" stroke="#231f20" stroke-width=".8"/><circle cx="11.6" cy="10.8" r=".65" fill="#231f20"/><circle cx="4.9" cy="12.3" r="2.25" fill="#3c3733" stroke="#231f20" stroke-width="1"/><circle cx="4.9" cy="12.3" r=".95" fill="#a1887f"/></svg>',
    tolltag: '<svg viewBox="0 0 16 16"><rect x="1.8" y="2.2" width="7.4" height="11.6" rx=".6" fill="#f1f3f4" stroke="#111" stroke-width="1.2"/><rect x="1" y="1.1" width="9" height="1.7" rx=".5" fill="#111"/><rect x="1" y="13.2" width="9" height="1.7" rx=".5" fill="#111"/><rect x="3.2" y="3.7" width="4.6" height="3.2" rx=".5" fill="#111"/><rect x="5" y="7.7" width="10.2" height="3.5" rx="1.5" fill="#fff"/><path d="M7.1 7.7h1.9L7.5 11.2H5.6zM10.4 7.7h1.9l-1.5 3.5H8.9zM13.7 7.7h1.1l-.3.9-1.1 2.6h-1.2z" fill="#d93025"/><rect x="5" y="7.7" width="10.2" height="3.5" rx="1.5" fill="none" stroke="#111" stroke-width="1.1"/></svg>',
    laneguidance: '<svg viewBox="0 0 16 16"><rect x="2.2" y=".7" width="11.6" height="14.6" rx="1.8" fill="#fff" stroke="#111" stroke-width="1.1"/><rect x="3.1" y="1.6" width="9.8" height="12.8" rx="1.1" fill="none" stroke="#111" stroke-width=".45"/><path d="M5.7 13.4V5.4" stroke="#111" stroke-width="1.6" fill="none"/><path d="M5.7 2.6L8.1 5.9H3.3z" fill="#111"/><path d="M5.7 10.8Q5.7 8.6 8 8.6Q10.5 8.6 10.5 7V6" stroke="#111" stroke-width="1.4" fill="none"/><path d="M10.5 3.6L12.5 6.6H8.5z" fill="#111"/></svg>',
    schoolzone: '<svg viewBox="0 0 16 16"><path d="M8 .9L15 5.4V15.1H1V5.4z" fill="#f7d417" stroke="#2b2b2b" stroke-width="1" stroke-linejoin="round"/><circle cx="5.4" cy="6.2" r="1.05" fill="#111"/><path d="M5.4 7.4L4.5 10.4L3.7 13M5.4 7.4L6.4 10.4L7 13M4.5 8.2L6.6 9" stroke="#111" stroke-width="1" stroke-linecap="round" fill="none"/><circle cx="10.1" cy="5.6" r="1.15" fill="#111"/><path d="M10.1 7L9.4 10.2L8.7 13M10.1 7L11 10.2L11.6 13M8.7 8.2L10.1 8.6L11.6 8" stroke="#111" stroke-width="1.1" stroke-linecap="round" fill="none"/></svg>',
    asked: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="#7b1fa2"/><text x="8" y="11.7" text-anchor="middle" font-size="10" font-weight="bold" fill="#fff" font-family="Arial,sans-serif">?</text></svg>',
    waiting: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.3" fill="none" stroke="#1e66f5" stroke-width="2.4"/></svg>',
    watching: '<svg viewBox="0 0 16 16"><circle cx="5.3" cy="4.9" r="1.8" fill="#ffe082" stroke="#b08d00" stroke-width=".5"/><circle cx="8" cy="3.8" r="2" fill="#ffe082" stroke="#b08d00" stroke-width=".5"/><circle cx="10.7" cy="4.9" r="1.8" fill="#ffe082" stroke="#b08d00" stroke-width=".5"/><path d="M3.4 6.2h9.2l-1.3 8.4H4.7z" fill="#fff" stroke="#d32f2f" stroke-width=".8"/><path d="M5.5 6.2l.6 8.4M8 6.2v8.4M10.5 6.2l-.6 8.4" stroke="#d32f2f" stroke-width="1.2"/></svg>',
    dupe: '<svg viewBox="0 0 16 16"><rect x="1.8" y="1.8" width="8.6" height="8.6" fill="#fff" stroke="#d32f2f" stroke-width="1.8"/><rect x="5.6" y="5.6" width="8.6" height="8.6" fill="#ffcdd2" stroke="#d32f2f" stroke-width="1.8"/></svg>',
    dupeMaybe: '<svg viewBox="0 0 16 16" opacity=".6"><rect x="1.8" y="1.8" width="8.6" height="8.6" fill="#fff" stroke="#d32f2f" stroke-width="1.4" stroke-dasharray="2 1.6"/><rect x="5.6" y="5.6" width="8.6" height="8.6" fill="#fff" stroke="#d32f2f" stroke-width="1.4" stroke-dasharray="2 1.6"/></svg>',
    camera: '<svg viewBox="0 0 16 16"><rect x="1" y="4.2" width="9.6" height="7.6" rx="1.4" fill="#d32f2f"/><path d="M11.2 7.1L15 4.8v6.4l-3.8-2.3z" fill="#d32f2f"/></svg>',
    train: '<svg viewBox="0 0 16 16"><rect x="3" y="1.3" width="10" height="10.4" rx="2.5" fill="#d32f2f"/><rect x="5" y="3.3" width="6" height="3.2" rx=".6" fill="#fff"/><circle cx="5.7" cy="9.2" r="1" fill="#fff"/><circle cx="10.3" cy="9.2" r="1" fill="#fff"/><path d="M5 12l-1.8 2.8M11 12l1.8 2.8" stroke="#d32f2f" stroke-width="1.4" stroke-linecap="round"/></svg>',
    stopsign: '<svg viewBox="0 0 16 16"><polygon points="5,.8 11,.8 15.2,5 15.2,11 11,15.2 5,15.2 .8,11 .8,5" fill="#d32f2f" stroke="#fff" stroke-width=".8"/><text x="8" y="9.9" text-anchor="middle" font-size="4.6" font-weight="bold" fill="#fff" font-family="Arial,sans-serif">STOP</text></svg>',
    xRed: '<svg viewBox="0 0 16 16"><path d="M4 4L12 12M12 4L4 12" stroke="#e53935" stroke-width="2.6" stroke-linecap="round"/></svg>',
    hidden: '<svg viewBox="0 0 16 16"><path d="M1.5 8s2.5-4.3 6.5-4.3S14.5 8 14.5 8s-2.5 4.3-6.5 4.3S1.5 8 1.5 8z" fill="none" stroke="#5f6368" stroke-width="1.5"/><circle cx="8" cy="8" r="2.1" fill="#5f6368"/><path d="M2.5 13.5L13.5 2.5" stroke="#d93025" stroke-width="1.7" stroke-linecap="round"/></svg>',
    noteOn: '<svg viewBox="0 0 16 16"><path d="M1.5 1.5h13v9L10.5 14.5h-9z" fill="#ffd54f" stroke="#a88600" stroke-width=".8"/><path d="M3.8 5h8.4M3.8 7.6h8.4M3.8 10.2h5" stroke="#6d5a00" stroke-width=".9"/><path d="M10.5 14.5v-4h4" fill="#e6b800" stroke="#a88600" stroke-width=".8"/></svg>',
    noteOff: '<svg viewBox="0 0 16 16"><path d="M1.5 1.5h13v9L10.5 14.5h-9z" fill="#f2f2f2" stroke="#a0a0a0" stroke-width=".8"/><path d="M10.5 14.5v-4h4" fill="#ddd" stroke="#a0a0a0" stroke-width=".8"/></svg>',
  };
  const FLAGS = [
    ['priority', 'High priority'], ['mapwork', 'Map work'], ['missingroad', 'Missing road'], ['closure', 'Closure'],
    ['maybeclosure', 'Maybe closure'], ['trafficlight', 'Traffic light'], ['schoolzone', 'School zone'],
    ['laneguidance', 'Lane guidance'], ['speedlimit', 'Speed limit'], ['tolltag', 'Toll tag'], ['asked', 'Asked'],
    ['watching', 'Watching'], ['dupe', 'Duplicate'], ['hidden', 'Hide'],
  ];
  const CHIPS = [['hidden', 'hidden'], ['asked', 'asked'], ['popcorn', 'watching'], ['dupes', 'dupe'], ['tolltag', 'tolltag'], ['seen', 'waiting']];

  // ===== PHONE SCAN =====
  // Reads open URs straight from Waze (same requests UR-MP makes) and works out the icons with UR Assist's rules.
  // Your UR-MP "Texas area" outline [lon,lat]. The scan keeps only URs inside it.
  const AREA = [[-103.0644,36.55543],[-99.94434,36.50246],[-99.92237,31.06411],[-93.48438,31.10175],[-93.44043,30.85685],[-93.792,30.04235],[-93.77002,28.62491],[-100.4057,28.53326],[-100.4478,28.61086],[-100.4922,28.65084],[-100.5008,28.6884],[-100.5685,28.81685],[-100.6323,28.90751],[-100.6673,29.05932],[-100.7628,29.15096],[-100.9962,29.35644],[-101.1411,29.46591],[-101.2475,29.52149],[-101.2846,29.5633],[-101.3698,29.66359],[-101.5267,29.75007],[-101.6369,29.74828],[-101.8188,29.77809],[-102.0495,29.77928],[-102.3778,29.75186],[-102.6744,29.67553],[-102.7695,29.53448],[-102.8014,29.39564],[-102.8625,29.20851],[-103.026,29.08558],[-103.1014,28.97195],[-103.1494,28.96279],[-103.2763,28.96805],[-103.3868,29.01775],[-103.7087,29.17285],[-103.8822,29.27143],[-103.969,29.28617],[-104.073,29.33564],[-104.156,29.38068],[-104.2231,29.46949],[-104.3354,29.51193],[-104.5201,29.64211],[-104.6135,29.82244],[-104.6726,29.91797],[-104.6961,30.02199],[-104.747,30.25699],[-104.849,30.38235],[-104.891,30.54473],[-104.9667,30.60287],[-105.0452,30.67418],[-105.15,30.74468],[-105.2471,30.78646],[-105.3121,30.80747],[-105.386,30.84123],[-105.5505,30.98561],[-105.6353,31.09215],[-105.7061,31.12989],[-105.7653,31.15832],[-105.8604,31.27972],[-105.8857,31.28196],[-105.9011,31.30156],[-105.9288,31.30708],[-105.9602,31.35495],[-106.0043,31.39261],[-106.0806,31.3989],[-106.1,31.41572],[-106.1093,31.42294],[-106.1306,31.4243],[-106.1425,31.4302],[-106.1566,31.43654],[-106.1647,31.4458],[-106.1731,31.45422],[-106.1852,31.45883],[-106.2027,31.46322],[-106.2191,31.47981],[-106.2245,31.50048],[-106.2368,31.51343],[-106.2472,31.54343],[-106.2805,31.56194],[-106.2884,31.58673],[-106.3027,31.6105],[-106.3026,31.6198],[-106.3099,31.6319],[-106.3237,31.64885],[-106.3343,31.66313],[-106.3476,31.69325],[-106.3531,31.69949],[-106.3644,31.70686],[-106.3734,31.71337],[-106.3782,31.72868],[-106.3847,31.7341],[-106.3992,31.74189],[-106.4047,31.74469],[-106.41,31.74782],[-106.4176,31.75181],[-106.4251,31.75338],[-106.4326,31.75425],[-106.437,31.7561],[-106.4446,31.76061],[-106.452,31.76445],[-106.4551,31.76412],[-106.4609,31.76206],[-106.4673,31.7594],[-106.4691,31.75714],[-106.4706,31.7524],[-106.4732,31.75039],[-106.4799,31.7489],[-106.4831,31.74808],[-106.4865,31.74771],[-106.4884,31.74794],[-106.4906,31.74889],[-106.4927,31.75041],[-106.4947,31.75188],[-106.4976,31.75418],[-106.5014,31.75646],[-106.5062,31.76063],[-106.5091,31.76086],[-106.5101,31.76113],[-106.5111,31.76347],[-106.5117,31.76709],[-106.5133,31.77024],[-106.517,31.77132],[-106.5208,31.77375],[-106.5285,31.78157],[-106.5283,31.78371],[-106.6045,31.8264],[-106.6446,31.89312],[-106.6508,32.0008],[-103.0644,32.00051],[-103.0644,36.55543]];
  const GRID = { w: -106.6508, s: 28.53326, nx: 27, ny: 17, step: 0.5 };   // UR-MP's Texas scan tiles
  const MAP_TEAM = 2218201706;
  const TYPES = { 6: 'IT', 7: 'IA', 8: 'IR', 9: 'MRa', 10: 'GE', 11: 'TnA', 12: 'WJ', 13: 'MBO', 14: 'WDD', 15: 'ME', 16: 'MR', 18: 'MP', 19: 'BR', 21: 'MSN', 22: 'PS', 23: 'SL' };
  const TYPE_NAMES = { 19: 'BLOCKED_ROAD', 23: 'MISSING_SPEED_LIMIT' };
  const MARK = { closure: 'clchk', schoolzone: 'szchk', trafficlight: 'tlchk', laneguidance: 'lgchk', speedlimit: 'slchk', missingroad: 'mrtxt', tolltag: 'ttchk' };
  const AUTO_FLAG = {
    closure: (d, t) => (t === 'BLOCKED_ROAD' && !!d) || closureAutoText(d),
    schoolzone: d => reportCode(d) === 'SCHOOL_ZONE' || /school\s*zone/i.test(bodyWithoutCode(d)),
    trafficlight: d => !!d && (/TRAFFIC_(LIGHT|SIGNAL)/.test(reportCode(d)) || trafficLightText(d)),
    laneguidance: d => !!d && (/LANE/.test(reportCode(d)) || laneGuidanceText(d)),
    speedlimit: (d, t) => t === 'MISSING_SPEED_LIMIT' || (!!d && (/SPEED_LIMIT/.test(reportCode(d)) || speedLimitText(d))),
    missingroad: d => missingRoadText(d),
    tolltag: d => !!d && (/TOLL/.test(reportCode(d)) || tollTagText(d)),
  };
  // --- copied unchanged from UR Assist ---
  const MAP_TEAM_TEXT = /^\s*thank you for your report\.\s*could you share what issue you encountered during your drive/i;
  const isMapTeamText = text => MAP_TEAM_TEXT.test(String(text || ''));
  const reportCode = d => (String(d || '').match(/^([A-Z_]{4,}):/) || [])[1] || '';
  const bodyWithoutCode = d => String(d || '').replace(/^[A-Z_]{4,}:\s*/, '').trim();
  const isCameraText = (code, raw) => {
    if (/CAMERA/.test(code)) return true;
    const t = bodyWithoutCode(raw);
    if (!t || /\b(dash\s*cam|street\s*view|body\s*cam|web\s*cam)\b/i.test(t)) return false;
    return /\b(flock(?:\s*(?:safety|cam(?:era)?s?))?|alpr|license\s*plate\s*(?:reader|cam(?:era)?)s?|(?:speed|red[\s-]*light|traffic|enforcement|police|photo|safety)\s*(?:camera|cam)s?)\b/i.test(t);
  };
  const isTrainText = (code, raw) => {
    const t = bodyWithoutCode(raw);
    if (code === 'RAILROAD_CROSSING' && /\btrains?\b/i.test(t)) return true;
    return /\btrains?\s+(?:on\s+(?:the\s+)?tracks?|stopped|blocking|parked|sitting)\b/i.test(t);
  };
  const isSafeStopSignText = (code, raw) => {
    const t = bodyWithoutCode(raw);
    if (!/\bstop\s*signs?\b/i.test(t)) return false;
    // Any mention of turns, routing, closures, or traffic signals stays in review
    if (/\b(turn(?:ed|ing|s)?|rout(?:e|ed|ing)|gps|told|direct(?:ed|ion|s)|closed|closure|traffic\s*light|signal|ran\s+a)\b/i.test(t)) return false;
    return /^\s*(?:new\s+|missing\s+|add\s+|no\s+)?stop\s*signs?\s*[.!?]*\s*$/i.test(t)
      || /\b(missing|new|add(?:ed)?|put\s+in|install(?:ed)?|no|needs?|unmapped|there\s+(?:is|are)|now\s+a|[234][\s-]*way|all[\s-]*way)\b[^.]{0,40}\bstop\s*signs?\b/i.test(t)
      || /\bstop\s*signs?\b[^.]{0,40}\b(missing|(?:(?:is|are)n'?t|not)\s+(?:on|in|shown|mapped|there)|doesn'?t\s+show|here|added|installed|now)\b/i.test(t);
  };
  const AUTO_RULES = [
    {
      id: 'camera', icon: 'camera', label: 'Camera / Flock report',
      test: (code, text) => isCameraText(code, text),
      safeSweep: () => true,
      sheetKeys: ['speed camera', 'camera', 'flock'],
      fallback: 'Thank you for your report. Volunteer map editors do not add speed, enforcement, or Flock cameras to the map, so we are closing this report. Safe travels!',
    },
    {
      id: 'train', icon: 'train', label: 'Train on the tracks',
      test: (code, text) => isTrainText(code, text),
      safeSweep: () => true,
      sheetKeys: ['unmapped'],
      fallback: 'We don\'t map the location of trains on the permanent Waze map.',
    },
    {
      id: 'stopsign', icon: 'stopsign', label: 'Stop sign report (unmapped feature)',
      test: (code, text) => /\bstop\s*signs?\b/i.test(bodyWithoutCode(text)),
      safeSweep: (code, text) => isSafeStopSignText(code, text),
      sheetKeys: ['unmapped'], // your URC-E "Unmapped Features" reply
      fallback: '',            // no made-up wording: if the sheet has no such reply, nothing is filled in
    },
  ];
  function autoState(description, comments = []) {
    if (comments.some(c => c.role === 'editor' || c.role === 'me')) return null;
    const rawDesc = String(description || '').trim();
    const repTexts = comments.filter(c => c.role === 'reporter').map(c => String(c.text || '').trim()).filter(Boolean);
    const combined = rawDesc ? (repTexts.length ? `${rawDesc}\n${repTexts.join('\n')}` : rawDesc) : repTexts.join('\n');
    if (!combined) return null;
    const code = reportCode(rawDesc);
    const rule = AUTO_RULES.find(r => r.test(code, combined));
    if (!rule || !feat(rule.id)) return null;
    const hasOtherMapIssue = t => speedLimitText(t) || missingRoadText(t) || tollTagText(t) || trafficLightText(t) || laneGuidanceText(t)
      || /\b(closed|closure|wrong\s+way|one[\s-]*way|address|house\s*number|turn\s+not\s+allowed)\b/i.test(t);
    // Blank initial report where the reporter's reply after Map_Team IS their report description (e.g. "Missing stop sign")
    if (!rawDesc && repTexts.length > 0) {
      const joinedRep = repTexts.join(' ');
      if (hasOtherMapIssue(joinedRep)) return { rule, state: 'review', sweepable: false };
      const sweepable = rule.safeSweep ? rule.safeSweep('', joinedRep) : true;
      return { rule, state: sweepable ? 'auto' : 'review', sweepable };
    }
    if (repTexts.length > 0) return { rule, state: 'review', sweepable: false };
    if (hasOtherMapIssue(rawDesc)) return { rule, state: 'review', sweepable: false };
    const sweepable = rule.safeSweep ? rule.safeSweep(code, rawDesc) : true;
    return { rule, state: sweepable ? 'auto' : 'review', sweepable };
  }
  const trafficLightText = d => {
    const t = String(d || '').replace(/^[A-Z_]{4,}:\s*/, '').replace(/[’‘]/g, "'");
    const TL = '(?:traffic|stop)\\s*(?:light|signal)s?|stoplights?|traffic\\s*lights?';
    const WANT = "(?:missing|new|add(?:ed)?|install(?:ed)?|put in|no|needs?|without|lacks?|unmapped)";
    const NOTMAPPED = "(?:(?:is|are)n't|not|missing)\\s+(?:on|in|shown|mapped|there)";
    // Broken or flashing lights are a different report, unless they also say it is missing or new
    if (/\b(out|broken|not working|flashing|timing|too (short|long)|stuck)\b/i.test(t) && !/\b(missing|new|unmapped)\b|not on the map/i.test(t)) return false;
    return new RegExp(`\\b${WANT}\\b[^.]{0,40}\\b(?:${TL})\\b`, 'i').test(t)
      || new RegExp(`\\b(?:${TL})\\b[^.]{0,50}\\b${NOTMAPPED}`, 'i').test(t)
      || /\b(?:new|missing)\s+(?:traffic\s*)?(?:light|signal)s?\b/i.test(t)
      || /\blights?\b[^.]{0,40}\b(?:aren't|isn't|not)\s+(?:on|in|shown on)\s+the\s+map/i.test(t);
  };
  const laneGuidanceText = d => {
    const t = String(d || '').replace(/^[A-Z_]{4,}:\s*/, '').replace(/[’‘]/g, "'");
    return /\blane\s*(?:guidance|assist|info(?:rmation)?|arrows?|instructions?|directions?)\b/i.test(t)
      || /\b(?:wrong|incorrect|bad|confusing|misleading|missing|no)\s+(?:turn\s+|left\s+|right\s+|exit\s+)?lanes?\b/i.test(t)
      || /\b(?:which|what)\s+lane\b/i.test(t)
      || /\b(?:told|tells?|telling|says?|said|directed|directs?|instructed)\b[^.]{0,40}\b(?:left|right|middle|center|centre|exit|turn|correct|wrong)\s+lane\b/i.test(t)
      || /\b(?:turn|exit|merge)\s+lanes?\b[^.]{0,40}\b(?:wrong|incorrect|missing|not|isn't|aren't|doesn't|don't)\b/i.test(t)
      || /\blanes?\b[^.]{0,30}\b(?:are|is|were|was)\s+(?:wrong|incorrect|off|backwards|mixed up)\b/i.test(t);
  };
  const speedLimitText = d => {
    const t = String(d || '').replace(/^[A-Z_]{4,}:\s*/, '').replace(/[’‘]/g, "'");
    if (/\b(?:camera|enforcement|radar|ticket|red[\s-]*light)\b/i.test(t)) return false;
    return /\bspeed\s*limits?\b/i.test(t)
      || /\b(?:posted|wrong|incorrect|new|missing|change(?:d)?|update)\s+speed\b/i.test(t)
      || /\b(?:limit|speed)\b[^.?!]{0,45}\b(?:15|20|25|30|35|40|45|50|55|60|65|70|75|80|85)(?:\s*(?:mph|mi\/h|km\/h|kph))?\b/i.test(t)
      || /\b(?:posted(?:\s+(?:at|is|are))?|signs?\s+(?:posted\s+)?(?:say|show|read|are|is))\s+(?:15|20|25|30|35|40|45|50|55|60|65|70|75|80|85)(?:\s*(?:mph|mi\/h|km\/h|kph))?\b/i.test(t)
      || /\b(?:15|20|25|30|35|40|45|50|55|60|65|70|75|80|85)\s*(?:mph|mi\/h|km\/h|kph)\s+(?:zone|sign|limit|posted|here)\b/i.test(t);
  };
  const missingRoadText = d => {
    const t = String(d || '').replace(/^[A-Z][A-Z0-9_]{3,}(?::\s*|\s*$)/, '').replace(/[’‘]/g, "'").trim();
    if (t.length < 8) return false;
    // Never flag as missing road if the Wazer is actually describing a closure, barricade, or construction
    if (/\b(closed|closure|closures|road\s*block(?:ed)?|blocked|shut\s*down|barricad\w*|detour\w*|construction)\b/i.test(t)
      && !/\b(not|isn'?t|wasn'?t|never)\s+(been\s+)?(closed|blocked)\b/i.test(t)) return false;
    // Ignore missing street-name or sign reports
    if (/\bmissing\s+(?:road|street|speed|stop|exit)\s+(?:name|sign)s?\b/i.test(t)) return false;
    return /\b(?:missing|unmapped|unlisted|newly\s+(?:built|paved|opened))\s+(?:road|street|ave(?:nue)?|blvd|boulevard|dr(?:ive)?|ln|lane|ct|court|way|pkwy|parkway|hwy|highway|freeway|exit|ramp|bridge|subdivision|neighborhood|extension|overpass|underpass|turnaround|u[\s-]*turn|alley)s?\b/i.test(t)
      || /\bnew\s+(?:road|street|highway|exit|ramp|bridge|subdivision|neighborhood|extension|overpass|underpass|turnaround)\b/i.test(t)
      || /\b(?:road|street|exit|ramp|bridge|subdivision|neighborhood|extension|alley)s?\b[^.?!]{0,35}\b(?:(?:is|are)n'?t|not|missing|doesn'?t\s+(?:show|exist|appear)|not\s+showing|needs?\s+to\s+be\s+(?:added|mapped))\b/i.test(t)
      || /\b(?:pave(?:d)?\s+road|add\s+(?:this\s+|new\s+|the\s+|missing\s+)?(?:road|street|subdivision|neighborhood|ramp|bridge))\b/i.test(t);
  };
  const tollTagText = d => {
    const t = String(d || '').replace(/^[A-Z_]{4,}:\s*/, '').replace(/[’‘]/g, "'");
    return /\b(?:no\s+toll\s*(?:tag|pass)|don'?t\s+have\s+(?:a\s+)?(?:toll|ez|tx)\s*(?:tag|pass)|avoid\s+tolls?|(?:put|sent|routed|took|taking)\s+me\s+(?:on(?:to)?|down|through)\s+(?:a\s+|the\s+)?toll)\b/i.test(t)
      || /\b(?:ez\s*tag|tx\s*tag|toll\s*tag)\b/i.test(t);
  };
  const closureAutoText = d => {
    const raw = String(d || '').trim();
    if (!raw) return false;
    if (/^(ROAD_CLOSED|BLOCKED_ROAD)$/.test(reportCode(raw))) return true;
    const t = raw.replace(/^[A-Z_]{4,}:\s*/, '').replace(/[’‘]/g, "'").trim();
    if (!t) return false;
    if (/\b(?:not|isn'?t|wasn'?t|never|no\s+longer)\s+(?:been\s+)?(?:closed|blocked)\b|\b(?:open\s+now|re-?opened|fully\s+open|back\s+open|no\s+closures?|no\s+signs?\s+of\s+construction)\b/i.test(t)) return false;
    if (/\b(?:store|shop|business|restaurant|place|location|office|school|park|account|report)\s+(?:is\s+|was\s+|permanently\s+)?closed\b/i.test(t)) return false;
    return /\b(road\s*closure|closures?|road\s*block(?:ed)?|barricad\w*|detour\w*)\b/i.test(t)
      || /\b(?:road|street|exit|ramp|highway|freeway|hwy|bridge|overpass|underpass|turnaround|intersection|lane|way|ave(?:nue)?|blvd|dr(?:ive)?|ln|pkwy)s?\b[^.?!]{0,40}\b(?:closed|blocked(?:\s+off)?|shut\s*down)\b/i.test(t)
      || /\b(?:closed|blocked(?:\s+off)?|shut\s*down)\b[^.?!]{0,35}\b(?:road|street|exit|ramp|bridge|highway|for\s+construction|due\s+to|for\s+road\s*work|until)\b/i.test(t)
      || /^\s*(?:it(?:'s|\s+is|\s+was)\s+)?(?:still\s+)?(?:closed|blocked(?:\s+off)?|shut\s*down|under\s+construction)\s*[.!?]*\s*$/i.test(t);
  };
  const US48_STEPS = [-124732,48170,0,-10,10,-7,35,-54,-2,-7,-6,-5,-2,-18,3,-10,9,-10,3,-13,11,-54,-1,-18,27,-29,15,-43,20,-12,22,-2,26,-12,4,-10,18,-19,27,-14,15,0,8,-6,8,-20,5,-27,23,-5,23,-19,6,-8,13,-47,16,-25,14,-34,16,-50,7,-34,3,-2,11,-57,8,-73,10,-27,3,-21,5,-12,19,-8,29,-43,17,-3,18,-15,27,-69,19,-71,7,-13,-1,-9,10,-59,5,-71,-2,-37,-9,-32,21,3,18,11,17,4,-14,27,-2,17,-11,33,2,8,7,6,20,7,56,-1,40,-11,9,-18,12,-8,-15,-13,8,-6,20,-5,33,2,11,-10,9,-2,41,2,22,-11,16,-12,-23,-9,-75,-19,-27,1,-25,-12,-4,-6,-32,-10,-9,-24,-6,-5,-12,-4,-16,7,-1,28,-3,5,-18,12,-27,-7,15,-26,15,-44,11,-52,0,-38,5,-4,11,-7,18,-1,41,-25,19,-7,9,6,20,-5,7,2,-8,9,-5,11,5,8,6,3,20,-11,32,2,4,4,-3,10,5,6,18,3,16,-19,15,-3,13,-8,16,-2,4,-9,-4,-7,-18,1,-14,-4,-31,-15,-20,-5,-7,-6,1,-23,-19,-9,-20,-5,2,-22,3,-10,27,-15,9,-22,17,-15,9,-15,-3,-14,-24,-15,-23,-31,5,-10,-4,-2,-28,10,-8,15,0,7,-9,0,-5,-8,-1,-20,3,-3,3,-21,23,-12,-2,-17,5,-7,12,1,-4,-31,-10,-2,-21,2,-22,-8,-8,8,-17,117,6,36,2,51,-27,34,-2,6,17,8,-12,15,-15,-3,-6,-8,1,-34,11,-108,0,-84,-8,-82,-11,-30,-6,-28,1,-2,20,12,17,-3,14,32,9,8,36,-7,10,-6,5,-4,1,-8,15,-14,45,-32,33,-5,70,44,10,1,29,-11,7,1,19,15,12,-1,5,6,0,6,23,4,20,-9,2,-23,9,-6,56,-7,32,1,34,5,0,-18,-72,-33,-24,-2,-23,5,-7,-3,0,-17,-19,-8,-25,-1,-40,24,-25,-14,-39,-9,-17,2,-25,-2,-3,-2,4,-6,21,-12,-1,-9,-12,-4,-49,12,-23,23,-46,21,-29,24,-9,-1,-13,-7,14,-5,36,-55,26,-53,15,-44,5,-62,-9,-33,-20,-3,-13,-5,-24,-23,1,-7,13,-9,12,-22,5,-38,1,-33,-7,-55,-13,-14,-1,-6,14,-5,26,-30,4,-18,0,-47,-12,-76,-6,-15,9,-6,-10,-55,-8,-17,-11,-3,4,-22,9,-19,3,-18,-5,-45,-7,-31,-7,-7,-28,-8,0,-3,35,0,9,-20,1,-37,-10,-63,5,-16,-7,-56,-15,-51,-16,-9,-6,-8,-4,-12,-2,-15,14,-4,-20,-96,-1,-22,-24,-78,-5,-12,-13,-7,-7,-33,-1,-27,9,-8,7,-25,-4,-35,-7,-19,10,-15,2,-10,-11,-46,2,-5,-9,-77,-8,-30,2,-59,-2,-26,-17,-84,-9,-17,1,-11,-6,-18,-1,-11,6,-4,1,-6,-2,-30,-6,-63,-9,-46,4,-22,-21,-146,-25,-149,-66,-252,-22,-55,-31,-66,-28,-48,-27,-37,-11,-8,-20,-4,-15,-13,-15,-20,9,-7,5,-8,7,-21,-14,-46,1,-13,-7,-26,-22,-58,-10,-11,2,-19,-4,-26,-21,-71,-43,-82,-52,-77,28,-51,9,-53,5,-2,18,7,18,-9,26,-43,-3,-14,34,-14,16,-35,0,-29,11,-23,-1,-8,-8,-27,-22,-48,-1,-31,-13,-21,7,-20,3,-25,-1,-43,-3,-20,18,-25,6,-29,-6,-27,33,-32,3,-26,14,-12,1,-19,-7,-4,5,-14,6,-2,4,-7,-4,-20,15,-22,41,-41,13,-6,17,0,56,-40,9,-23,2,-42,-5,-53,-12,-42,-11,-27,-14,-27,-11,-9,7,-12,9,0,36,-24,9,-10,4,-1,14,10,12,-6,18,-22,4,-9,7,-52,16,-17,6,-23,13,-14,4,-18,-4,-6,0,-10,9,-15,10,-6,1,-37,15,-41,3,-30,-9,-65,-35,-145,-37,-85,-6,-4,-9,2,-5,-4,-1,-9,6,-8,-2,-23,6,-12,1,-33,3,-3,13,3,13,-5,13,-21,-6,-39,-19,-63,-21,-50,-19,-32,-152,-228,-35,-67,-19,-30,-4,-14,4,-5,-2,-10,-12,-28,-12,-19,-1,-5,7,-16,11,-15,18,-14,9,-18,2,-25,15,-35,-16,-39,1,-15,20,-17,15,-7,7,-10,24,-18,82,-48,27,-30,48,-15,29,-12,24,-26,6,-12,1,-36,11,-9,4,4,9,-1,20,-11,40,-40,16,-11,25,-40,25,-12,22,-47,27,-18,29,-13,12,-36,2,-44,8,-29,22,-12,15,-27,7,-24,4,-39,-2,-11,-3,-5,21,-52,-49,-106,-7,-40,0,-27,-4,-11,4,-25,13,-20,-2,-11,8,-21,-1,-13,5,-8,11,-7,11,-27,2,-25,9,-18,5,-2,19,-27,4,-22,16,-18,9,-17,19,-51,4,-26,-7,-27,-14,-27,-18,-20,-10,-3,13,-18,1,-19,14,-4,51,-40,13,-28,8,-1,34,-21,5,-9,14,-11,6,0,38,-26,27,-35,54,-25,19,-17,36,-43,3,-8,5,-2,26,-40,22,-10,7,-7,11,-24,35,-23,10,-3,37,-29,48,-17,73,-44,7,-13,36,-46,18,-31,0,-25,-7,-12,11,-21,6,-4,4,1,3,12,12,3,15,-3,20,-14,18,-24,9,-5,10,-17,-2,-8,-25,-5,26,-36,3,-15,11,-11,5,-22,-12,-41,-31,-71,-20,-39,-12,-8,50,-3,-8,12,0,5,10,11,15,9,17,3,58,-7,25,-8,36,-20,24,-20,14,-26,17,-13,11,-2,18,-10,10,-21,24,-11,21,12,25,-1,17,-8,13,-11,26,-11,17,-16,22,-7,13,-16,12,-6,8,-11,50,6,3,8,-7,31,-13,7,-5,23,18,-4,21,-21,12,2,12,10,-10,12,-11,1,-13,9,0,7,-6,9,-16,3,-9,7,0,8,4,2,13,-1,7,4,-1,3,-8,4,-2,10,1,8,17,15,15,-3,9,6,-5,11,-10,7,-18,5,-17,11,-1,13,7,24,8,16,-6,25,0,15,35,7,5,-3,10,1,46,26,25,-7,67,-31,29,-31,10,-23,0,-6,-20,-22,-18,-12,-20,2,-11,-8,-8,-1,-20,6,-4,4,-4,-1,1,-15,5,-8,-6,-12,-24,-8,-8,-14,-8,2,-7,5,-15,2,0,-2,16,-26,23,-14,2,-13,3,-2,18,-4,11,5,22,0,11,-3,14,-13,0,-19,9,-26,-3,-18,-20,-7,-10,-13,-2,-10,4,-4,1,-12,37,-14,40,-9,11,-7,-14,-9,-1,-5,11,-18,33,-23,10,-1,41,-30,10,-27,8,-40,-2,-13,9,-21,9,-6,17,-32,1,-21,42,-17,24,-34,-16,-6,-29,3,-27,17,-9,23,-14,14,-16,-7,-12,3,-27,18,-2,15,-17,2,-49,34,-43,2,-10,9,-2,7,-42,2,-19,13,6,8,14,-3,4,5,-10,10,-21,12,-1,10,11,4,2,10,-14,17,-5,29,23,10,8,-3,5,15,-8,5,-5,-3,-6,3,-9,56,-13,15,-9,5,-57,-6,-14,6,-8,-20,-19,-3,-9,-7,8,-57,9,-38,3,-42,-3,-32,-4,-12,-16,-9,-1,-15,4,-24,-6,-15,3,-16,18,-26,5,-3,22,9,20,-20,6,-19,2,-26,21,-43,22,-34,0,-22,-11,-71,-7,-25,12,-22,2,-23,14,-13,12,-2,12,-8,7,-17,22,-20,1,-19,31,-1,21,-14,33,-43,46,-45,51,-33,49,-25,40,-8,16,1,23,2,4,11,11,3,39,-11,21,17,13,7,9,0,35,-16,33,-30,53,-83,21,-45,-18,-54,-1,-36,-7,-31,-18,-38,-29,-34,-10,-6,-18,-3,-1,7,-34,26,-12,2,-6,-19,-28,-35,-9,-3,6,-7,16,-9,6,0,1,4,7,-2,10,-6,7,-35,-19,-3,1,-10,5,-6,-3,-20,27,-60,-2,-11,3,-11,11,-10,0,-30,-2,-6,12,-18,-2,-22,6,-15,14,-14,23,-11,16,-27,10,-9,12,-8,17,0,17,-7,63,-32,37,-29,50,-52,11,-26,12,-16,14,-7,3,-15,15,-25,5,-3,38,-8,29,-14,17,-30,14,-50,11,-23,-1,-11,22,-19,27,-12,25,-32,31,-19,25,-21,16,-30,1,-40,25,-24,5,-15,34,-17,56,-16,6,2,22,-8,23,-29,18,-13,24,-44,42,-39,7,-2,27,-23,23,-24,34,-1,22,-13,39,2,23,-19,19,-37,3,-46,-17,-53,-9,-16,-8,-30,41,-42,70,-28,7,-9,18,-9,5,0,1,15,6,3,35,-2,15,-5,24,-18,13,0,11,-5,7,-8,8,-16,5,-22,1,-40,-10,-59,-31,-99,24,-3,5,-7,3,-14,23,-13,6,-9,0,-15,-6,-27,-21,-60,11,-18,11,-7,15,-26,-2,-13,-38,-88,-6,-23,8,-15,15,-12,42,3,70,-34,20,-33,14,-15,6,-27,20,-1,9,5,101,7,46,12,37,-4,117,6,23,-3,29,-10,50,3,31,-3,52,-25,31,-1,51,-25,20,-1,18,8,41,2,66,-22,20,-1,24,13,-3,5,16,3,33,0,22,5,58,-8,22,-18,76,-21,33,-21,38,-35,20,1,21,-15,12,-13,24,-15,11,-3,11,2,12,-8,9,-14,13,-40,20,-37,21,-30,27,-7,59,-39,20,-5,12,4,9,-1,19,-8,32,-7,33,-17,27,-6,40,-17,10,3,73,-12,15,-6,35,-27,22,21,38,10,39,-3,27,4,11,6,58,-3,41,6,26,-3,23,-11,36,-30,23,-29,19,-29,50,-99,0,-26,-2,-11,-11,-4,-23,-25,17,-33,14,-6,12,5,24,-4,44,-24,58,-9,47,17,29,2,-5,26,7,14,24,-3,24,-7,44,-23,24,-19,35,-35,29,-22,60,-34,14,-14,50,-14,37,-18,26,-22,29,-10,59,-59,11,-22,24,-7,2,6,4,2,39,-21,38,-35,12,-19,24,-8,24,-14,42,-31,36,-38,107,-128,35,-46,13,-28,22,-59,12,-23,27,-112,2,-26,-4,-15,-9,-10,-9,2,-8,-11,1,-18,20,-19,6,-16,2,-34,-5,-27,3,-26,9,-31,10,2,12,12,11,5,16,1,17,-7,11,-10,32,-53,4,-22,0,-21,8,-42,1078,89,1327,96,-45,-70,-17,-19,-27,-13,9,-23,-14,-29,18,-14,-16,-28,-2,-29,563,-170,1125,-351,727,-221,839,-264,485,-156,2866,1,1,451,1676,0,42,-36,14,2,8,10,16,5,20,-11,14,-2,37,-20,7,-17,24,-18,15,-33,31,-44,23,-58,35,-21,9,-28,13,-13,5,-20,13,-14,30,-10,18,-17,25,-14,26,-4,27,-22,75,-7,35,-26,16,-1,8,-12,-2,-13,10,-21,5,-6,24,0,14,-22,19,1,7,-3,33,-42,42,-45,11,-4,10,-31,9,-3,21,1,23,-16,3,-8,7,-5,61,-20,7,-18,15,1,24,-16,7,-18,11,-8,6,-35,22,-32,13,-5,11,0,31,-22,5,-13,9,-7,88,-54,6,-17,-3,-17,3,-2,33,-6,13,-9,28,-11,5,-10,11,0,8,5,9,0,26,-24,6,-1,17,6,19,-1,4,-5,-1,-11,3,-1,18,7,9,-8,8,-12,13,0,7,-18,44,-8,3,-3,3,-13,10,-11,35,-21,1,-12,12,-5,7,6,23,-3,13,2,5,-5,1,-8,15,-12,6,-39,8,-12,34,-7,13,2,26,-35,10,-35,12,-24,11,-44,-4,-8,9,-30,9,-10,-5,-10,-3,-19,22,-16,20,-8,8,-31,13,-5,35,-29,10,-37,12,-5,6,2,21,-23,2,-15,8,-11,16,-33,-1,-17,-7,-30,3,-25,6,-11,1,-10,-8,-16,-11,-5,-3,-14,6,-15,-3,-12,14,-9,5,-25,5,-15,-4,-19,4,-31,8,-14,13,-10,2,-12,24,-19,3,-17,6,-8,5,-1,9,-25,11,-8,7,-1,26,-40,0,-11,11,-18,3,-24,16,-27,-4,-14,32,-36,24,-12,17,-19,67,-37,5,-16,14,-13,10,0,33,-23,20,8,54,-14,28,-17,2,-10,5,-6,16,-8,0,-21,17,-9,15,-17,1,-13,13,-14,23,-16,19,-2,19,-8,24,-27,25,-8,1,-7,18,-11,63,-24,9,3,41,-5,6,-4,2,-6,36,1,24,-3,66,-19,12,-9,-2,-23,13,-7,11,7,15,-22,17,-18,11,-6,17,-8,8,1,29,-7,14,-12,35,7,19,-16,13,0,21,5,33,-18,0,-16,25,-6,25,-28,6,-18,16,-2,18,-12,7,-13,66,-23,7,3,7,15,7,4,6,-1,3,-7,-4,-13,8,-4,12,7,7,-5,-3,-10,18,-3,8,-5,3,-7,-2,-11,7,-3,12,11,13,-3,8,-7,6,2,11,10,62,-13,2,-7,21,6,8,6,8,-2,12,3,-2,15,15,18,2,40,23,18,3,13,34,10,7,8,0,7,18,12,7,22,6,2,6,11,-2,12,3,7,18,6,26,-9,6,12,12,5,15,-3,6,15,-4,10,4,3,3,0,10,-10,9,0,12,6,11,10,-4,17,-17,4,-15,8,-3,6,3,19,15,13,-2,18,10,29,-4,9,7,6,15,-2,19,6,2,19,16,23,-8,33,2,11,24,50,-2,28,38,27,-7,8,4,16,8,-1,4,7,-6,16,6,3,16,-5,6,6,2,23,-4,10,5,10,13,6,31,29,-6,8,1,11,8,11,2,15,11,16,6,4,10,-6,31,-2,7,3,10,11,16,4,10,-2,11,5,7,13,7,-2,11,-14,12,0,26,14,0,14,5,3,18,1,57,-7,21,-9,25,-1,10,23,0,10,14,33,-2,12,24,24,8,-1,8,4,4,7,6,1,14,-2,20,-15,16,5,4,-10,14,-1,15,-9,27,-6,19,6,26,-34,18,-11,26,-11,32,3,7,-3,3,-5,24,-2,11,6,-2,9,2,3,37,2,14,-4,13,9,9,-3,7,-8,21,-3,8,-7,7,1,11,8,19,0,18,-4,22,8,22,-13,16,4,18,-10,20,6,23,-11,40,-10,7,-5,17,8,28,0,16,-17,11,5,5,10,4,2,22,3,21,-3,7,3,14,21,15,2,10,-14,4,-19,10,-4,20,5,28,16,7,-1,13,-8,1,-12,7,-5,6,-2,16,5,10,-1,-1,-10,19,-13,-1,-17,19,-19,12,-34,5,-6,12,-3,25,3,8,-3,6,-7,4,-7,-7,-45,8,-18,13,-6,15,21,-2,22,11,15,17,-4,5,-8,-5,-14,8,-35,-17,-32,0,-7,6,-10,20,5,42,-5,19,-5,2,-11,20,-27,8,-4,6,1,8,4,15,-10,28,1,27,-10,3,-18,14,-11,6,-24,13,-12,13,-25,38,-14,9,-8,15,0,6,-5,2,-9,36,-21,18,-4,11,-28,20,-4,17,-13,15,-1,26,-15,3,-5,-1,-14,10,0,19,-33,1,-9,-10,-13,3,-5,13,-11,20,-7,2,-11,11,-10,17,-9,18,-5,17,-15,11,-27,4,-41,14,-46,-1,-29,-5,-14,13,-15,-2,-14,9,-11,30,-1,-1,-14,4,-12,8,-13,18,-15,-4,-12,2,-7,4,-3,10,3,14,-3,11,-20,4,-15,-6,-10,5,-18,14,-7,11,-15,1,-24,-5,-12,12,-43,20,-7,5,-8,12,-6,16,1,0,-33,17,-13,32,-11,1,-9,-14,-24,6,-16,16,-20,55,-17,-3,-7,-7,-6,-22,-5,-2,-4,30,-34,1,-16,-13,-24,6,-13,24,-28,6,-16,28,-34,-8,-28,1,-6,41,-42,6,-2,18,2,8,-4,8,-35,4,-7,11,0,11,-4,25,-18,20,0,21,-12,37,-12,8,-19,18,-21,0,-10,4,-9,35,-20,9,-41,18,-29,28,-11,31,-3,0,-13,-7,-14,2,-13,20,-23,17,-6,7,-13,-1,-6,-10,-18,3,-11,19,-14,5,-8,-1,-43,8,-4,19,-1,9,-28,7,-3,9,1,7,12,6,-2,11,-32,6,-6,7,-5,18,1,12,-15,1,-5,26,-27,10,-19,10,-8,7,-3,19,6,17,-1,11,-10,-8,-14,12,-6,15,-3,35,15,8,-2,5,-13,13,-8,0,-9,-7,-4,0,-2,5,-2,17,5,8,7,15,-11,10,-23,18,-12,1,-4,-11,-20,-6,-45,9,-2,21,4,14,-10,4,-9,-4,-15,-11,-15,-1,-13,8,-27,-4,-31,-7,-8,-9,-19,3,-16,-16,-13,-10,-1,-7,-8,8,-10,6,-2,22,2,7,-2,7,-14,-9,-18,9,-11,7,-1,18,8,11,-4,10,-14,-3,-27,12,-13,7,-34,-4,-17,-10,-8,9,-13,0,-11,-11,-20,13,-16,-5,-12,-16,-11,-2,-5,8,-27,-3,-13,15,-12,17,6,11,-20,17,-15,10,-4,0,-4,-13,-8,-4,-5,6,-17,9,-10,42,-11,12,-7,3,-9,-7,-27,12,-14,22,-1,15,-7,11,-15,7,-27,20,-28,2,-42,31,-21,-1,-31,9,-38,23,-35,11,-61,-4,-10,0,-10,4,-4,23,-8,16,-3,23,-25,13,-23,-11,-35,-11,-8,3,-8,22,-18,4,-9,3,-2,20,0,17,13,6,3,7,-1,10,-4,14,-13,40,3,10,-4,8,-14,8,-4,21,5,15,-17,15,-6,30,8,8,-1,9,-6,19,12,18,-2,9,-9,8,-28,10,-5,25,-2,6,-3,3,-5,1,-14,16,-4,18,-9,4,-18,8,-6,18,-3,3,-7,-1,-10,10,-10,15,0,20,7,7,9,14,0,14,6,14,-4,9,-19,14,-4,18,3,17,-12,18,1,8,-9,36,8,14,-2,7,-7,1,-14,25,-14,14,-2,17,-25,32,-5,9,13,9,0,4,-4,-5,-11,3,-13,11,-17,21,-11,7,10,30,0,-4,-13,-7,-8,12,-13,16,-13,28,3,16,-10,8,-10,5,1,14,18,26,-17,5,-9,19,13,22,6,8,-8,7,-1,9,5,-4,5,5,2,4,-3,7,-20,31,-7,10,25,18,-2,30,3,2,-7,12,-8,17,10,15,-9,21,4,27,9,10,-2,16,-11,24,-1,36,8,6,-5,5,-13,20,0,11,-10,39,-1,9,2,8,-3,6,-7,26,1,3,-4,7,-1,12,3,5,-5,0,-10,17,-10,19,-20,10,-19,15,-3,3,-10,-3,-7,24,-6,4,5,9,-3,3,-14,13,-3,8,-31,36,-7,18,5,13,-5,6,-7,4,-22,22,-10,28,-3,22,3,8,10,5,19,-6,33,-8,5,6,9,18,9,25,-1,4,6,17,7,27,-2,-4,13,4,4,29,-4,19,11,22,2,19,-3,10,4,10,-3,11,-10,11,7,0,15,-6,47,0,44,-13,2,-31,-17,-4,30,-47,3,-24,6,-20,19,6,10,0,13,-14,20,-1,15,4,19,-3,19,-12,12,0,18,17,28,14,12,-17,25,-84,185,-32,0,6,18,-12,28,2,27,-29,55,1,25,-22,76,-2,31,-10,66,13,3,6,37,16,140,5,90,8,84,-11,3,20,94,-2,6,-26,-1,-17,-9,-18,-3,-15,-7,-10,-9,-10,-4,-23,-2,-40,11,-46,3,-10,10,-1,18,3,11,6,4,22,-1,25,25,46,26,24,26,12,5,15,-8,3,-20,-19,-17,5,-13,-7,-4,-12,0,-10,-13,-10,-3,-10,2,3,-7,12,-5,24,-4,25,23,32,16,21,0,10,3,15,13,32,71,3,11,-2,13,6,26,7,7,8,21,8,39,6,9,15,44,28,23,-5,11,2,9,31,65,6,1,6,17,-62,16,-31,12,-21,17,-18,25,-7,16,1,31,13,24,-40,-15,-53,1,-43,27,0,19,22,14,39,-10,76,1,37,8,16,-15,30,10,21,4,23,-6,10,-18,13,-14,3,-18,15,-4,23,2,32,57,11,13,8,5,7,21,7,3,46,64,14,9,13,26,18,11,5,9,-5,12,-5,31,13,23,-3,4,-26,-6,-85,-49,-39,3,-39,16,1,11,60,46,117,53,16,-2,-6,-36,19,-12,8,2,37,-15,28,1,25,23,12,6,25,23,31,18,42,30,13,26,0,6,-23,34,18,22,-3,53,5,19,14,22,8,4,58,-3,4,-7,6,-30,-5,-21,17,-21,4,-14,19,-4,33,9,11,0,40,34,69,30,59,36,33,-2,-1,-13,-29,-16,-3,-8,8,-10,11,-6,-7,-21,-9,-5,-33,-8,-42,-7,-16,-7,-13,-13,-22,-2,-23,-8,-10,-12,-46,-35,-80,-55,-56,-2,-30,-21,2,-25,-35,-23,-26,9,-7,-13,-1,-12,-32,-10,-8,-12,-6,-26,-21,-20,-16,-24,-13,-28,-33,-38,-65,-33,-48,-74,-1,-16,10,-24,-30,-30,-36,-75,-48,-60,-69,-127,-57,-155,-16,-72,-23,-165,3,-105,-4,-118,12,-92,32,-75,20,-74,31,-71,-62,-24,84,-13,59,-198,24,-95,18,-127,14,-45,10,5,-38,223,-25,94,-32,103,-42,115,-52,178,-19,90,-10,86,-2,88,7,93,14,82,22,83,40,109,39,84,44,85,72,121,50,69,46,48,42,74,55,63,62,60,94,80,72,54,88,58,146,76,43,19,43,39,10,25,48,35,20,8,19,17,83,50,142,65,194,76,71,32,129,69,24,17,71,32,149,76,24,0,34,7,5,10,24,22,56,36,25,28,33,27,114,78,15,21,28,23,56,37,222,131,73,53,8,-1,-8,7,-15,-4,-39,2,-26,17,-11,-9,-3,-38,-40,-12,-14,-8,-113,-85,-12,-17,-95,-55,-46,-38,-20,23,2,19,8,18,-4,38,21,6,25,1,14,-22,77,56,69,60,31,-8,28,26,0,30,7,28,0,49,-4,18,-28,15,-12,3,5,18,17,28,-73,14,-18,10,-15,19,-3,15,10,19,19,17,6,10,-6,9,-25,19,-2,10,11,20,32,26,7,15,23,-2,7,-5,2,-14,13,-21,6,-1,22,4,20,10,6,8,2,16,14,26,35,36,59,24,21,-19,15,5,13,-10,12,1,3,-64,-16,-69,-26,-41,-20,-21,-16,-15,-20,0,10,-17,12,-5,28,0,23,8,92,19,32,8,24,11,16,2,11,-5,17,-16,2,-7,21,-3,8,-18,-16,-5,-21,-2,-22,12,-13,2,-13,-7,-11,-11,-4,-6,1,-16,-15,-9,-19,-7,-18,-2,-20,4,-16,-7,-24,-34,-61,-44,-16,-17,1,-12,3,-3,18,1,16,7,14,0,23,34,14,13,24,15,75,37,499,193,95,20,69,2,94,-4,-3,7,3,5,19,13,53,26,24,6,58,11,209,22,129,-6,50,12,29,3,40,0,50,-8,146,-34,84,-27,206,-87,86,-26,40,-10,78,-12,214,-42,43,1,28,6,39,23,54,20,53,4,64,1,-23,17,16,10,32,2,-18,16,-24,-10,-32,-2,-17,-6,-18,29,-11,24,34,26,-15,6,-31,-4,-20,5,-31,26,-8,18,8,9,29,-13,-4,19,38,8,13,-14,8,-13,53,29,85,31,-5,25,12,9,33,-17,23,2,14,14,12,3,29,-10,29,3,6,-20,0,-20,-4,-11,-14,1,-9,13,-9,-19,-18,-16,6,-9,15,-4,-1,-16,-22,-15,27,-5,70,33,32,7,15,1,26,-10,44,7,34,-3,11,-8,4,-24,-9,-26,0,-23,-22,-28,24,-8,54,12,10,-1,7,-4,12,-39,5,-28,11,-14,-5,-20,14,-2,21,9,10,-17,0,-23,25,-29,26,12,18,3,23,12,15,15,21,1,18,-25,20,-10,-13,-15,-20,-8,5,-11,-16,-9,0,-14,34,6,-4,-35,24,9,8,12,15,-10,11,6,19,29,20,0,20,-5,5,-12,-8,-16,2,-9,18,-6,7,-19,43,-17,-1,-9,18,-4,9,-21,4,-20,-12,-14,4,-12,9,-8,-3,-15,-14,-1,-18,5,-18,12,4,21,-1,16,7,14,-10,7,-24,-19,-26,20,-16,25,1,20,-28,-10,-9,-16,-3,-15,-15,-19,-17,-5,-24,0,-2,-7,32,-33,24,-18,60,-22,19,-5,71,-5,14,-8,21,-20,35,-6,27,0,8,-7,24,-6,19,2,20,10,13,-7,6,-12,44,-31,20,-26,18,-10,8,-21,-16,-18,27,-10,28,-4,15,54,10,12,15,-5,6,11,22,4,9,17,13,1,12,-20,17,9,13,31,-4,10,9,8,29,-5,4,24,10,21,21,1,6,9,-6,9,7,5,30,-11,13,8,-28,18,2,18,-12,18,2,14,18,9,14,-8,12,-19,27,19,48,-12,10,6,17,24,-6,14,11,12,15,-1,12,-23,17,-12,9,-13,-9,-65,30,31,-4,24,28,16,5,-16,22,-16,18,-7,31,-67,14,1,-5,-19,-21,-3,7,-35,29,-5,15,-9,1,-18,-17,-3,4,-15,22,-8,165,99,37,32,66,38,12,18,61,35,40,12,117,-15,54,-15,32,2,16,-22,16,-5,1,-12,70,-16,54,-21,27,-24,27,-46,11,-6,9,-11,18,-4,40,6,19,19,6,28,-3,14,10,11,24,-3,13,-18,3,-43,-17,-4,0,-8,-16,-8,9,-20,-10,-11,3,-16,-20,-15,-14,-3,-18,-41,-31,-25,-27,-57,19,4,37,31,71,76,34,17,7,25,26,-14,8,-13,-1,-33,76,-31,5,27,-11,11,2,22,16,19,14,3,6,7,5,30,7,7,13,-6,19,-21,27,44,-57,4,-13,14,21,13,38,4,18,11,19,-14,10,13,-22,35,-31,-4,-9,-13,-25,-7,-22,11,-4,18,2,33,-22,22,3,4,-6,12,-18,6,-7,6,-13,24,-2,13,-9,5,-12,3,-4,-9,-15,-15,-4,-10,-17,-4,-13,13,-4,14,-7,8,-47,43,-8,-25,-19,-8,-9,10,11,13,-3,3,-16,1,-24,10,-77,1,-13,8,-7,10,-5,-5,-5,-13,-22,-7,-23,40,4,29,-44,20,2,19,-38,-4,-32,14,-17,28,-24,2,-3,29,20,1,22,12,-8,11,-21,1,-13,15,-4,12,4,10,9,2,26,-14,11,-16,35,-15,1,28,-64,33,25,5,30,-9,28,14,48,-4,48,-29,-1,10,-23,27,-23,13,14,22,-5,35,38,-1,19,-27,-3,-26,5,-21,32,4,10,42,20,-16,16,-2,-8,16,-34,17,2,29,13,10,16,19,4,14,9,4,19,-14,13,6,16,-2,13,-7,9,-11,11,-4,34,-1,2,5,-16,9,1,26,7,4,0,8,-16,-5,-25,-14,-14,2,-11,8,-3,21,-27,5,-10,5,-1,9,21,7,93,14,15,5,19,12,0,10,-5,3,-31,-3,-17,-6,-22,1,-11,5,4,11,38,27,17,4,18,1,14,-5,7,37,6,11,-32,3,6,21,-7,5,-22,-8,-42,-71,-17,-7,-36,-5,-11,9,0,44,-26,2,-28,13,0,12,0,17,10,8,29,14,13,0,9,7,3,10,-3,8,-46,-5,-27,11,-14,2,-23,16,-11,-7,-6,-13,4,-8,1,-10,-8,-7,-49,-28,-30,-11,7,-11,-1,-25,-8,-13,0,-14,-9,-15,1,-20,-7,-16,-15,-9,-25,-8,-23,-1,-11,5,-20,1,-19,10,-31,29,-4,20,3,8,30,10,-6,8,-9,5,-20,-13,-27,-9,-29,-4,-14,1,-21,12,-5,10,-8,22,-6,26,39,39,36,2,20,-3,30,-20,17,4,-16,24,5,13,43,13,6,32,21,10,16,21,23,17,23,-6,8,1,24,18,26,3,14,11,20,0,23,11,4,-2,6,-16,9,-1,13,10,1,20,17,18,11,31,35,14,18,17,21,8,15,10,8,16,-11,19,-6,5,-27,9,13,17,17,5,21,1,22,-9,13,-16,-2,-18,-6,1,-4,-5,-2,-20,3,-5,19,2,85,26,104,37,67,16,45,7,49,3,37,-2,4,-5,62,-26,7,24,40,-20,25,-17,18,-5,28,1,37,18,51,-8,13,3,18,-26,14,-1,32,13,14,-3,16,-13,1,-6,25,-3,26,12,7,8,0,10,13,7,15,-1,9,-12,9,2,7,5,-5,12,2,7,22,18,43,2,12,-8,3,-10,5,-1,21,2,8,12,22,-1,61,-20,11,-14,0,-3,-7,-1,-2,-5,2,-18,4,-4,20,8,16,2,20,-6,21,36,8,20,3,50,-2,26,9,18,-7,30,13,23,8,5,1,17,-3,17,20,25,11,24,-6,7,-2,26,27,9,8,7,5,13,14,11,27,-10,25,-16,19,-2,18,-21,6,-20,-2,-30,11,-20,2,-15,-9,-25,-22,-39,1,-6,12,-10,14,-62,41,-26,20,-6,8,-8,7,-15,21,-21,36,-21,17,-21,1,-14,-12,-15,-21,-8,-30,0,-42,-14,-19,-1,-21,3,-36,19,-13,-4,-18,-21,-57,-6,-4,-9,66,9,124,-3,37,2,65,12,79,9,99,24,138,23,125,27,27,-9,62,6,296,51,159,20,118,4,104,-9,23,-5,35,2,59,-4,113,-17,76,-19,133,-40,90,-33,77,-33,148,-82,45,-38,33,-21,96,-41,13,0,7,-18,9,-12,31,-30,32,-25,21,-10,19,-3,9,2,34,-10,21,-12,41,-39,27,-50,12,-4,12,-13,-2,-10,4,-8,8,-6,2,-11,-5,-72,-17,-27,-17,-6,-17,5,-9,13,-12,44,-8,35,-3,29,2,61,-19,-13,-11,-23,-1,-14,4,-29,16,-59,18,-43,27,-38,9,12,25,9,28,3,69,-6,81,-44,57,-19,39,-28,41,12,127,57,100,36,84,71,-9,11,-97,-72,-103,-34,-110,-46,-58,19,-4,33,-26,11,-21,31,49,3,35,-8,44,4,24,12,5,15,17,3,9,5,23,33,11,3,10,-1,17,-12,-25,-37,10,-13,4,-1,6,12,14,8,31,14,13,2,61,31,7,0,64,40,8,2,14,-2,14,5,8,13,45,29,67,34,24,7,17,-3,43,15,8,-15,10,-8,10,-3,19,-2,26,-8,30,4,6,3,7,13,2,11,-3,19,-2,3,-4,29,-5,9,-12,1,-6,24,29,23,39,25,21,3,6,8,-3,15,1,9,4,6,13,6,9,-3,1,-8,9,-7,29,-1,9,3,20,-15,11,-2,11,2,32,18,11,-6,11,9,20,-2,20,9,39,2,23,-7,9,-12,59,-38,1,-7,87,-41,16,-15,40,-6,32,-19,71,-34,26,-24,22,-14,19,-44,24,-14,9,-16,4,-20,-4,-7,1,-9,6,-8,13,-7,19,-29,9,-9,44,-15,10,-9,1,-9,28,-14,19,1,23,-9,9,-27,5,-28,-6,-17,0,-18,5,-61,16,-4,5,-9,9,-4,13,0,7,-11,19,-13,19,0,5,-16,12,-22,23,-6,8,4,23,-3,23,-13,16,-26,1,-20,25,-29,-2,-17,8,-38,9,-3,15,2,18,-6,21,-14,18,-2,12,-12,2,-7,-13,-32,9,-19,14,-13,4,-8,-7,-23,11,-7,4,-15,23,3,11,7,1,10,26,30,17,-10,30,-3,22,2,36,-8,29,0,31,-4,22,-11,-1,-17,7,-19,-2,-6,-23,-6,7,-23,36,-2,-2,-9,23,-11,6,-27,-10,-27,3,-7,23,3,2,-22,12,-20,15,-18,6,-3,14,-27,-41,-56,32,-93,-14,-36,43,-25,-6,-48,11,-41,10,-16,-8,-37,0,-4,5,-5,-7,-15,-4,-2,-1,-8,-1,-19,4,-4,1,-13,-7,-19,-8,-8,5,-15,-3,-8,-19,-14,-9,-19,0,-33,-10,-22,-15,-21,-4,-25,2,-8,-13,-31,-13,-7,-5,-10,1,-25,-35,-31,-7,-16,-3,-17,17,-3,10,-24,-3,-22,1,-50,-31,1,-17,77,-6,76,-13,7,-5,-4,1,-47,11,-68,15,-57,-3,-79,-17,-52,-3,-24,2,-23,20,-41,46,-38,13,-16,9,-23,15,-14,8,-24,0,-28,-8,-19,1,-13,12,-34,28,12,7,14,-15,8,-9,17,-1,7,4,21,5,7,20,1,15,-5,2,11,24,-6,13,4,14,23,-5,27,8,26,16,19,20,18,-2,19,-6,7,-3,15,-12,16,-22,17,-2,13,-51,12,-35,20,-4,12,3,8,15,4,13,24,14,16,-11,27,20,3,29,-13,15,-17,50,-31,22,-2,20,-34,3,-29,-12,-13,13,-13,-9,-13,-14,-2,-1,-15,43,-20,21,-5,18,0,3,20,-19,21,1,31,-4,20,1,5,12,8,16,-8,2,-8,8,-4,20,-7,18,0,11,-18,10,-45,-10,-25,-8,-2,-7,-8,-1,-9,-15,-20,2,-6,-26,-15,-24,-10,5,-8,-1,-12,-17,-4,-19,-13,-45,-67,-7,-23,-5,-7,-14,-13,-11,-2,-16,-9,0,-14,-20,-19,-19,-29,-24,-3,-9,-7,-3,-5,1,-11,-17,1,-5,26,-38,15,3,-8,28,-31,24,-56,-1,-7,17,-13,32,-34,19,-28,26,-26,29,-37,-1,-20,30,-25,63,-113,8,-27,9,-14,14,-39,94,-153,63,-80,19,-43,5,-28,-2,-37,14,-2,3,45,19,8,22,-4,30,6,6,6,22,4,4,7,-9,62,-17,45,-2,20,6,6,7,2,25,1,20,28,9,4,32,0,13,-8,1,-19,-6,-3,-15,0,-7,-5,-3,-16,2,-18,24,-7,8,-5,4,-75,-6,-13,-6,-46,-18,-41,-2,-17,-6,-19,-7,-3,-6,4,-20,33,-13,3,-35,-1,-6,-5,-2,-15,32,-28,12,-17,26,-96,6,-57,11,0,23,9,15,1,-10,19,-1,18,10,17,17,-23,26,4,6,-24,-5,-14,5,-7,12,1,27,-8,6,-19,40,-21,12,-10,9,-11,1,-5,33,-32,24,-51,12,-33,12,-58,6,-64,6,-21,7,-64,40,-82,14,-12,-2,-34,4,-10,14,-18,5,-25,14,-9,28,-51,7,-2,14,41,10,8,9,4,30,-4,33,-17,34,-27,33,-11,43,-22,4,-14,44,-9,10,-10,30,-7,2,-28,27,-20,-1,-25,5,-14,39,13,22,-15,1,-30,16,-20,2,-24,30,-15,8,-12,0,-14,7,-15,17,-9,6,-15,-7,-17,2,-12,16,-20,23,-21,22,-56,-4,-9,0,-12,10,-6,13,0,11,-26,-4,-16,-13,4,-6,-2,-8,-8,-4,-8,3,-7,-3,-12,-7,-7,-3,-9,-9,-44,-1,-24,17,-14,8,-15,5,-10,1,-19,7,-8,13,-4,26,-25,15,-8,29,9,28,1,24,-5,27,10,29,0,27,7,15,-1,1,22,25,12,26,4,27,-4,10,12,17,-4,10,-13,37,-22,4,3,0,14,20,2,11,-14,10,2,25,15,14,18,25,4,29,9,68,6,20,16,7,-3,20,-19,30,9,22,-20,-18,-27,0,-30,-8,-40,-28,-45,-48,-35,-123,-104,10,-11,86,57,80,73,43,46,42,31,49,49,31,71,123,191,27,71,1,35,-24,-36,-72,-137,-18,-29,-48,-29,-28,-5,-11,17,3,15,12,10,27,12,25,34,3,11,-3,6,-10,1,-6,7,0,25,6,14,-8,6,-9,23,-2,33,10,34,15,6,12,29,-4,7,0,18,5,20,4,9,20,15,10,15,17,36,5,29,5,7,11,9,31,11,13,2,12,-8,7,-9,2,-7,-6,-11,-7,-26,16,-20,6,0,3,12,-1,26,9,38,16,31,8,69,2,145,8,101,5,9,4,52,12,84,9,32,19,181,22,124,6,146,-4,51,1,5,4,1,1,24,-15,63,-48,160,-23,53,-22,40,-21,51,7,6,-8,24,-32,57,-41,91,-20,39,-39,120,-8,0,-11,25,-19,73,-20,30,-1,15,-32,97,-63,122,-62,108,-39,79,-18,47,-24,82,-14,80,-4,53,1,25,4,28,15,47,25,27,36,14,2,7,-36,72,-14,54,-42,50,-93,122,-168,254,-29,53,-37,47,-22,37,-81,160,-117,247,-77,184,-16,46,-6,36,-2,37,-5,25,-7,17,-12,15,-6,14,-14,40,-83,334,-4,37,-1,61,-10,21,-4,60,-15,15,-14,1,-7,6,13,19,-9,32,0,46,16,97,-22,18,-10,26,-1,28,13,40,18,26,24,72,2,50,-5,20,-12,-4,-7,-17,-20,0,-7,9,-13,5,-9,-5,-11,4,-7,8,3,7,22,11,18,20,16,2,3,-5,12,4,19,56,-3,34,4,27,32,3,9,12,-2,7,6,11,16,20,25,21,21,-2,5,5,-1,14,12,30,2,34,14,15,6,11,-13,9,-15,2,4,41,32,56,42,50,15,31,13,13,-5,11,-18,10,-18,-11,-41,2,-5,4,4,15,6,8,13,-4,26,6,11,10,18,0,7,-12,6,0,13,14,27,53,1,31,-4,21,5,21,-8,4,-10,-1,-12,-8,-25,11,-18,17,11,14,32,-5,23,-7,7,2,34,30,20,8,9,8,21,34,10,10,-3,10,-8,2,-9,-2,-19,6,0,7,17,14,0,8,-6,19,23,-1,28,-9,14,-10,7,1,46,38,12,13,-6,4,-13,-1,-14,4,-8,8,4,17,24,16,18,0,1,-12,18,-1,13,5,35,20,15,19,6,15,-1,21,-9,3,-7,-3,-27,11,-6,9,-13,8,46,48,15,10,16,3,6,-4,9,1,64,30,28,20,32,41,20,16,-9,19,-40,31,-20,-3,-23,16,-5,13,13,14,16,-1,3,13,19,7,26,-23,44,-11,-1,-27,7,-9,21,4,22,14,25,-1,25,9,28,17,52,20,11,7,-2,11,12,13,16,40,-4,21,-25,-1,-22,37,-5,14,13,36,20,0,13,6,16,-5,4,-7,1,-15,5,-5,20,4,29,21,20,-5,6,-12,6,-1,54,38,73,40,22,-16,11,6,5,14,19,18,27,13,44,12,40,7,36,-4,26,34,7,0,52,25,31,19,-2,18,19,33,-11,16,-50,3,2,19,4,9,37,6,23,-17,0,-9,14,-7,31,11,7,11,85,29,9,8,-3,12,17,10,8,14,64,39,55,17,6,21,-3,7,-9,-3,-4,-5,-20,0,-12,19,0,8,17,26,14,12,6,15,23,15,36,14,15,-2,18,-17,5,-15,61,14,6,-8,13,-3,44,3,21,43,4,15,-2,7,7,18,38,20,46,15,8,12,50,37,16,33,-9,31,1,16,18,73,10,24,5,27,46,83,16,23,56,49,22,34,69,73,75,66,50,37,99,57,42,18,87,26,44,7,32,15,125,36,108,10,98,2,41,-2,42,-6,76,-18,10,-20,-1,-7,39,-16,11,8,3,25,10,34,31,60,38,96,49,95,89,110,78,69,105,75,94,54,140,65,114,69,72,28,147,37,173,24,47,3,94,-4,33,-15,64,-18,30,-14,-6,-30,19,-27,12,26,30,47,107,123,77,67,77,53,96,83,64,43,37,28,-8,11,-21,7,-5,-1,-23,-27,-102,-86,-39,-37,-89,-65,-90,-82,-27,-21,-4,-12,-79,-94,-151,56,0,7,57,-1,-4,70,16,3,23,-19,-4,-69,61,-17,5,25,7,13,15,12,-4,11,17,12,12,16,24,44,12,4,8,11,5,3,5,-6,7,5,2,29,11,6,6,-9,7,-3,4,2,5,11,9,5,20,-1,14,10,23,28,33,30,2,21,-15,8,-6,7,1,11,7,10,1,9,-31,15,-45,14,3,-9,11,-9,20,-30,4,-11,-6,-5,-64,4,-10,12,-19,14,-11,57,-27,18,-12,-6,-5,-18,-10,-18,-1,-17,-12,-10,-64,-9,-21,-7,-47,-2,-128,-69,-131,38,-83,47,-13,40,7,16,182,-97,169,93,32,11,31,29,11,19,12,7,10,19,-4,25,4,8,14,18,27,20,5,20,12,10,10,18,0,16,-4,18,-10,19,-18,8,-49,7,-5,3,-34,1,-76,13,-228,88,-75,4,-60,53,2,24,83,-41,111,-26,72,-29,49,8,104,-40,26,0,-21,74,-33,49,34,29,43,-10,73,9,13,19,15,-6,-21,-39,-109,-3,46,-98,54,-40,14,0,10,9,13,4,13,-6,4,-16,23,-9,1,-3,9,-1,11,8,14,-1,9,-7,15,-3,9,1,6,9,8,1,22,-1,23,-10,17,-3,7,1,5,6,18,0,29,-13,24,0,17,-8,15,-3,7,3,0,10,10,10,64,22,9,13,-4,21,4,5,10,6,13,-2,12,-6,4,3,10,12,1,19,12,11,3,11,-1,11,9,9,24,10,-1,17,14,20,4,3,30,4,7,8,2,13,12,14,35,14,23,-16,40,3,22,5,-3,13,15,12,16,6,17,16,-12,29,0,17,28,22,-11,49,-14,28,12,40,0,12,-8,16,-13,13,-5,19,1,7,-27,40,-3,18,-19,9,-8,14,-41,17,-29,3,-20,-2,-48,-17,3,-8,6,-1,11,-11,0,-8,-21,-12,-15,-19,-15,-4,-9,-60,0,-69,-26,-98,-17,-21,-10,2,-6,8,10,31,-11,28,-3,89,-13,46,49,68,-6,13,6,23,-10,14,-38,22,-21,-3,-11,3,-83,0,-37,-5,-58,-15,-46,-26,-22,-4,-23,-1,-18,21,-1,9,-16,12,-63,-14,-13,-9,-55,-17,-58,-2,-17,-2,-4,-3,-60,-3,-24,11,-6,7,-2,13,20,27,-43,75,-29,80,8,66,51,65,18,-11,-44,-68,-2,-51,45,-104,23,-9,38,3,11,-5,23,-26,33,3,34,-4,22,12,33,6,8,15,30,22,10,17,56,8,32,-1,19,8,5,8,-36,10,-11,10,-30,-1,-80,64,2,6,6,3,54,-30,20,-25,44,-5,65,-28,48,-10,25,12,-37,24,-18,31,-17,10,-13,13,3,4,5,1,15,-6,6,-9,11,-5,30,-32,28,-15,86,13,29,8,5,5,-1,6,-20,44,-36,15,-33,50,-22,2,-18,15,4,17,24,-7,29,-3,51,-50,27,-9,10,-19,15,-8,12,-16,22,-8,56,-12,34,-2,-31,17,-20,17,11,24,-12,26,-8,6,15,4,28,-14,11,-32,28,-25,19,-28,-4,-32,20,-25,12,-9,42,-21,2,10,-8,31,-13,24,-10,9,-1,12,-16,19,-1,17,3,6,-11,17,-10,6,-5,13,-3,16,5,14,1,15,-4,4,-17,0,-6,8,-7,27,-28,42,7,27,-8,37,-4,3,-13,-10,-21,-2,-18,18,-24,7,-8,5,-20,36,-11,28,17,5,4,11,26,1,10,-2,5,-13,-9,-19,15,-8,2,9,13,0,25,-4,11,-9,11,4,13,-4,9,-21,3,-19,24,-11,13,-15,0,-37,15,-16,4,-17,0,-7,-9,-10,-4,-23,7,-11,15,-3,9,-7,6,-25,-4,-16,19,-18,34,-74,19,-77,-1,-28,4,-6,10,0,4,-4,-4,-26,3,-8,45,-9,7,-9,5,-14,7,-1,13,-16,24,-45,0,-17,22,-25,32,-52,6,-16,11,-4,9,-15,7,0,3,7,-19,35,-18,41,-89,157,-59,94,-55,115,-46,129,-38,142,-17,84,-17,47,-31,61,-28,69,-46,161,-18,9,-19,1,-25,-15,-38,-8,-44,14,-82,17,-46,25,-17,4,-13,-1,-18,-13,-11,4,-4,-20,3,-24,2,-11,12,-2,-4,-17,-31,10,-5,28,-32,0,-2,-23,-20,-3,-34,9,-5,-3,-7,-10,-1,-9,-15,-1,-13,13,1,21,-6,35,-12,13,-13,3,-8,5,-4,11,-38,20,-15,19,-8,6,-26,7,-34,0,-17,10,-7,18,2,12,10,21,1,13,-10,28,-5,4,1,17,7,15,-22,25,-6,-3,-5,-22,-18,-26,-22,-2,-11,5,-9,11,-40,27,-6,9,-63,11,-25,-9,-17,3,-40,28,12,8,28,4,36,20,14,-22,36,3,28,-13,13,-22,23,-17,8,-2,10,5,9,19,42,9,39,-2,27,-22,12,-32,4,0,3,-7,-13,-15,-5,-3,-3,-15,7,-8,38,-22,16,-19,9,-2,18,8,11,-6,0,-15,8,-8,6,0,48,-27,16,-20,-4,-3,0,-7,23,-28,17,-7,16,19,13,11,35,14,7,8,23,-1,3,-5,0,-7,11,-1,33,84,-21,42,-19,12,-23,5,-10,16,1,6,-6,5,-11,-2,-21,-13,-19,4,9,20,2,14,-7,7,6,22,-4,2,-78,-9,-22,9,-10,9,11,15,10,6,7,-4,47,2,7,2,5,9,24,1,44,9,-4,4,-16,1,-12,6,-7,23,-18,25,-29,22,-10,11,7,14,15,1,5,4,-1,13,4,4,22,-4,6,-13,50,-21,25,-26,3,-9,26,-10,7,-9,4,12,-1,13,8,22,17,18,3,12,-7,60,-13,34,-16,27,-13,9,-4,-2,0,-8,-9,-10,-22,-2,-24,10,-7,14,11,18,18,-1,28,15,5,7,-2,4,-58,12,-25,-1,-28,9,-9,17,-15,14,-92,-2,-16,6,-31,30,-9,15,3,10,-18,31,1,14,-23,14,-1,7,4,4,-3,3,-20,6,-24,1,-13,4,-6,10,-1,15,-6,4,-34,4,-42,51,-19,30,-21,27,-40,22,-42,33,-17,21,-22,9,9,17,18,0,32,-15,16,-11,6,-24,9,-15,16,-1,23,-8,29,-26,3,-20,18,-3,10,-11,16,-28,20,-14,22,3,22,-19,7,-11,49,-23,18,-4,24,-41,23,-29,0,-35,27,-22,12,5,8,19,18,0,73,-37,9,1,9,-3,19,-17,53,12,29,-8,1,4,-14,18,-13,6,-27,4,-7,10,15,21,10,8,12,4,3,6,-13,25,8,10,-7,21,6,38,-4,6,3,17,13,11,9,-1,2,-8,8,-1,9,4,15,16,14,56,-29,22,-78,36,-72,20,-11,10,-36,22,-2,11,-4,4,-23,3,-25,10,-19,43,-7,7,-36,18,-22,15,-3,19,-10,20,-15,4,-14,-5,-22,0,-20,9,-16,-1,-3,-7,-18,-11,-17,9,-4,10,-17,10,-28,2,-51,-6,-36,9,-36,25,-26,5,-25,12,-5,13,10,9,-5,20,-19,18,-9,0,-8,4,-28,25,-5,9,14,30,5,33,-32,26,-12,-5,-14,-18,-15,-10,-53,0,-25,-22,-77,-14,-25,1,-15,6,-6,8,-2,12,-8,11,-21,14,6,14,-8,20,-6,31,2,18,13,27,26,31,8,15,-1,7,16,18,-3,18,17,8,2,30,-4,8,2,6,6,4,25,-1,14,-21,27,7,17,12,52,-2,-5,-7,-38,-21,-21,1,-14,-6,-37,-46,-17,-3,-26,-40,-10,-30,14,-46,-4,-22,14,-31,43,-23,20,6,50,26,9,9,5,10,16,-5,16,2,16,17,31,18,28,3,14,-24,3,-13,11,-14,4,-32,9,-16,45,-26,8,-10,1,-19,57,-23,22,-15,7,20,-24,51,-11,7,14,27,29,-12,-15,-10,9,-7,15,-34,16,-15,-3,-27,-7,-2,15,-15,18,-9,27,-6,12,13,67,-1,29,-9,11,1,42,-12,38,-27,13,-34,10,-19,15,7,15,-4,27,-34,8,3,-5,13,9,16,-9,18,31,8,4,-14,-5,-8,10,-13,0,-7,9,-13,16,1,13,-4,20,-23,11,-20,8,-7,12,1,8,-4,11,-13,3,6,-10,29,-2,27,-6,12,-2,8,19,19,-10,17,-24,23,-8,14,-23,26,-14,41,5,19,20,18,-1,3,-28,12,-6,-6,-15,-4,-14,-8,-15,0,-11,6,-12,15,8,15,16,-8,19,4,14,-2,32,38,1,21,-2,6,-15,8,-12,19,-36,27,-5,9,-37,32,-13,22,-12,34,3,17,-1,34,5,26,-14,30,-7,32,-1,22,6,27,-17,1,-9,7,-5,10,-2,22,25,11,8,9,2,8,15,6,11,17,9,25,-7,10,-12,-5,-8,3,-2,12,28,22,-3,25,18,4,7,-2,0,-4,10,-1,1,7,-4,10,12,17,-21,16,-3,16,19,2,6,8,27,6,28,22,-11,22,-34,20,16,21,1,7,-11,32,1,14,3,5,-42,23,-5,6,-8,3,-17,-3,-7,8,-18,9,-8,13,0,22,-21,4,-10,8,6,8,-20,16,-7,12,9,4,32,-12,9,-12,15,0,8,-13,10,4,7,-13,-5,-10,3,-4,9,-3,26,4,21,-11,17,11,7,14,22,12,25,6,21,11,6,8,-13,4,-28,15,5,23,16,13,27,-7,8,10,-22,16,3,12,12,-1,-7,17,1,15,-17,7,2,13,28,-6,14,1,11,-7,-2,-18,-15,-6,25,-8,-3,-21,9,-12,-7,-16,15,-1,6,23,19,16,-10,17,-19,12,17,21,0,14,14,9,4,19,-1,19,21,6,6,-30,-17,-22,-9,-25,11,-18,16,-8,26,15,7,8,11,2,21,28,13,-1,44,31,21,1,20,11,-11,27,-11,3,-15,-2,-16,11,-3,9,21,41,32,10,58,3,6,10,7,3,23,-5,3,-19,-9,-9,-10,-20,-11,-33,-15,-24,3,-4,6,1,5,7,8,2,13,-11,0,-3,-6,-10,-14,-5,-10,-15,-28,-13,-6,-8,1,-6,4,-2,33,-1,1,-17,-21,-6,-10,5,-17,4,-61,1,-5,-11,-19,-10,-2,-7,4,-4,-13,-6,-14,2,-10,-4,-17,-17,10,-9,-4,-14,-22,-22,-8,0,-8,-8,-32,-63,-16,-18,-8,-16,-4,-19,18,-3,8,-9,20,-43,2,-30,-10,-21,-2,-11,11,-10,23,-9,8,5,-8,10,-4,16,3,23,7,22,19,10,39,-3,-14,-28,-16,-6,-9,-13,6,-14,14,-22,0,-10,-38,-27,-17,-2,-10,7,-30,6,-18,-2,-17,22,-9,22,1,14,-10,-5,-8,-12,-3,-23,-31,-43,-8,-18,-4,-32,1,-33,-11,-24,1,-11,7,-3,7,16,11,5,9,-1,7,4,3,4,-8,28,3,14,18,5,10,-13,15,5,-1,7,-5,9,3,10,23,13,8,-12,3,-10,6,-1,8,5,-3,4,1,11,18,4,18,-6,10,-9,-1,-35,5,-10,-3,-20,12,-33,-2,-8,-5,-8,-21,-2,-27,10,-20,26,2,4,-8,0,-5,-21,-24,-5,-8,-13,-1,-16,-14,-18,-11,-6,-6,-21,0,-22,-7,-44,8,-15,18,8,0,11,-6,14,2,14,10,12,17,-3,3,-3,-3,-6,24,-5,3,0,2,11,15,12,16,-1,0,-22,39,-42,25,2,19,-15,9,-21,19,-2,13,-12,30,2,32,-23,18,-18,8,-17,-14,-10,-48,33,-22,-6,-16,7,-12,11,-12,-7,-15,4,1,11,-5,19,-21,-8,-21,-14,-19,7,-6,15,-10,-3,-17,-11,-8,1,-8,-6,11,-12,-4,-7,-35,-19,18,-3,10,-12,4,-8,-5,-13,3,-4,4,-1,25,8,5,-2,-3,-13,-17,-21,-26,1,-28,-6,-9,2,-9,-8,4,-18,31,-34,18,-26,2,-11,-1,-10,12,-18,20,-13,-16,-21,8,-16,28,-5,65,-77,15,-8,14,-3,36,22,25,-2,5,-14,12,-11,26,-10,-4,14,-8,11,0,7,5,6,12,25,-4,8,-19,16,0,6,8,12,25,10,7,21,-2,8,10,13,28,-8,12,-25,-2,-17,-5,-4,-12,-5,-36,-6,10,-5,21,-28,2,-11,12,-11,3,-8,-3,-13,26,6,5,8,-14,6,0,11,16,8,-2,26,26,41,25,13,26,8,2,-12,-10,-16,-10,-3,-11,-20,-10,-11,2,-12,-7,-13,-9,-10,6,-5,3,-11,12,-18,10,2,-3,9,6,4,13,-1,19,-17,5,-16,-18,-9,-14,-3,-10,6,-54,-17,-10,-9,4,-10,-12,-31,10,-19,12,-8,1,14,37,17,31,-7,9,7,16,4,16,-12,-10,-19,-26,-13,-17,-26,9,-16,13,1,0,7,15,5,24,-5,7,-8,-16,-16,-19,-9,-10,5,-15,-5,-2,-22,-24,-37,8,-20,-3,-24,-4,-6,13,-13,24,6,29,15,2,6,46,34,25,-2,21,-7,25,13,27,-9,14,-1,9,-6,-7,-10,-24,-21,-10,-1,-8,7,-46,-32,-1,-6,6,-1,26,0,7,5,10,-1,22,-15,3,-13,-5,-11,-13,-12,-6,-2,-8,-21,-6,-7,-13,-3,-7,-10,-28,-2,-14,2,-33,-15,15,-30,-9,-12,-16,-12,-10,-25,-21,-10,-9,-15,0,-20,-42,-45,-15,-23,-16,-36,4,-12,-3,-17,-10,-13,-9,-22,-4,-18,2,-14,-21,-34,-1,-18,3,-11,-7,-36,-27,-37,-5,-14,-4,-29,7,-8,-8,-12,-2,-12,15,-25,-3,-13,1,-14,35,-48,8,-28,0,-10,-10,-19,0,-8,8,-7,17,-1,13,6,-1,11,-10,5,-2,14,9,1,3,4,15,5,16,-7,-4,-11,19,6,41,41,21,14,4,11,14,9,1,9,-4,10,10,4,7,11,0,9,8,11,-3,49,13,5,6,-4,14,9,29,29,9,15,0,10,6,13,23,32,32,34,8,13,-6,12,-20,-1,-2,16,13,5,71,83,1,7,-12,3,-2,32,11,19,20,65,8,6,13,37,11,12,31,49,32,35,36,32,14,5,42,0,6,-5,5,-12,5,0,16,11,13,12,55,84,81,103,22,34,17,34,18,54,42,90,14,38,9,11,8,1,25,65,12,62,-17,210,-13,77,-3,34,-7,25,-5,7,-5,-1,-5,-17,-30,-4,-25,8,-32,17,-113,106,-8,12,9,14,-9,6,0,23,-6,20,-28,37,-34,24,-8,2,-14,16,1,22,-10,67,3,19,8,11,5,2,2,17,-4,11,-9,8,3,31,-32,42,-4,16,-21,15,-32,16,-2,11,-19,11,-9,22,-17,29,-33,22,1,3,-19,20,-3,17,5,17,12,13,9,-1,6,12,-9,7,7,35,-41,27,-8,8,-2,9,1,15,26,30,25,6,32,36,20,-7,-5,-17,-12,-14,-8,-8,-7,-1,-17,-16,-12,-3,-1,-3,10,-19,6,1,43,-28,1,-10,-3,-5,-19,-22,7,-10,-3,-26,3,-5,-16,-3,-1,-17,1,-10,7,-9,28,-2,2,-6,22,-12,19,-2,23,-37,10,-10,33,-13,9,-21,25,-17,9,7,14,1,8,-4,7,-6,0,-7,12,-21,26,-21,6,9,11,5,20,-4,10,-26,36,-11,14,-17,14,-3,14,-32,-4,-8,31,-21,10,8,3,10,13,12,20,-1,43,4,10,7,12,-9,3,-8,-3,-11,64,-4,57,-15,18,-16,1,-15,-12,-45,-51,-83,-23,-76,9,-9,29,-2,27,3,25,10,12,2,6,-4,45,39,26,13,7,8,7,23,41,52,32,28,2,5,-10,7,0,5,43,60,20,19,4,13,33,33,33,26,20,8,10,15,29,20,62,31,47,16,5,4,1,13,40,24,32,30,31,39,2,8,-12,15,3,13,19,1,15,6,36,41,99,134,28,52,17,22,20,148,13,68,25,102,8,20,-3,2,4,20,37,115,16,61,6,73,-6,37,-5,12,-1,28,-15,28,-20,1,-1,-7,14,-11,1,-12,12,-5,-7,-32,-7,0,-53,12,-17,11,-32,10,-26,13,-23,-9,-12,3,-6,7,-6,0,-13,-17,-8,-2,-8,8,-52,18,-9,24,10,13,14,-6,27,7,10,6,40,14,26,12,7,-5,75,60,9,14,-15,20,-2,17,-6,7,-11,4,7,11,8,-3,8,10,-8,4,5,17,20,0,22,-7,5,-5,2,-20,-14,-13,-10,-21,2,-12,7,-9,30,-8,3,-12,-12,-9,21,-5,59,6,-9,-33,107,34,59,14,18,1,14,-5,102,-4,30,5,52,-6,142,29,66,20,25,2,20,-12,44,0,23,4,184,41,192,67,95,29,15,2,283,79,74,24,282,105,178,62,32,6,30,12,18,19,-8,6,-26,-1,-9,5,-20,0,-41,-10,-1,-17,-6,-6,-32,-8,-16,-12,-21,-7,-11,2,-5,-2,2,-11,-2,-4,-6,-1,-3,4,-15,0,-7,-13,-19,-4,-14,8,-21,24,2,7,-2,9,-17,12,-9,1,-28,-20,-11,-1,-27,12,-32,-2,-13,10,-9,16,6,9,-3,3,-18,1,-19,8,-18,18,0,13,8,12,9,5,12,1,6,-6,0,-20,35,16,11,9,16,19,0,3,-7,2,-23,-7,-11,5,-34,-11,-18,-1,-23,-7,-49,-43,-15,-9,-27,-2,-32,-34,-45,-14,-39,-23,-4,-5,-20,-12,-51,-16,-72,-4,-38,-10,-28,-3,-52,5,-62,-7,-108,4,-44,-2,-4,-3,-38,11,-28,-1,-31,-6,-8,-37,-80,-24,-66,20,-36,5,-15,-5,-7,2,-21,11,-19,17,-8,-1,-2,-29,-3,-5,-23,2,-1,8,-7,5,-27,3,-21,8,-7,-4,-8,-24,-15,-5,-33,-4,-22,6,-48,-17,-16,0,-20,-20,-2,-14,-20,-7,-38,13,-16,-3,2,-14,-26,-26,0,-6,-14,-20,-13,-6,-16,21,-15,9,-4,10,3,12,6,3,7,-2,8,8,2,-5,-1,-4,7,-10,4,8,14,0,1,9,-6,6,4,26,-8,6,18,21,35,19,36,13,8,18,18,5,4,12,-1,5,14,17,47,14,11,-5,1,-10,14,1,2,9,17,13,18,8,4,-16,6,3,6,11,0,9,24,9,16,-12,9,15,18,6,15,0,13,-9,35,10,33,28,-18,18,41,6,44,18,25,-10,14,8,13,18,7,-1,25,15,25,9,7,-2,1,-4,40,-14,19,4,6,21,46,35,8,3,36,-6,29,30,24,18,26,7,8,5,-11,16,12,2,14,15,5,-1,5,-21,-2,-5,11,-10,-1,-4,-8,-3,-1,-4,10,-7,33,3,7,3,6,9,21,0,8,-5,33,13,29,2,3,0,-6,-26,38,18,10,-5,-2,-5,3,-5,16,1,9,6,1,7,13,9,9,2,9,-3,12,1,25,5,19,-3,15,3,12,-4,24,-17,18,13,8,2,2,-5,12,-1,21,11,13,-1,21,9,53,-1,12,-16,39,8,-1,7,15,6,6,-5,10,0,57,5,10,7,-1,9,4,0,23,0,12,-8,9,8,3,17,10,7,7,1,6,-1,16,-13,28,-11,22,0,28,21,62,-3,34,4,6,9,11,-5,25,13,29,-6,31,4,18,-5,8,-9,-3,-12,6,-4,23,10,48,10,65,6,96,29,70,12,28,4,44,-5,8,14,20,22,-1,25,22,12,6,15,-3,11,8,2,2,-3,3,3,-3,26,6,17,-2,19,-26,30,-5,15,44,9,-5,74,-16,8,-19,-7,-5,23,3,4,4,-1,1,-4,50,-2,1,-12,12,-5,5,6,7,22,2,22,-13,5,-4,5,0,19,-4,23,-6,10,0,5,10,1,9,-2,7,-5,5,-28,8,-5,16,-20,21,-1,9,-5,15,-16,-2,-15,-6,-6,-4,0,-3,-9,5,-23,16,-13,12,2,6,6,12,4,2,12,18,11,-10,23,17,11,3,5,29,-36,-9,-16,-14,-5,-14,-14,-18,-1,-24,-20,3,-4,-1,-8,-12,-30,-9,-6,-10,-11,-9,-25,-18,-17,0,-10,-12,-12,15,-13,1,-7,-9,-6,-11,1,-15,-6,-1,-5,12,-9,13,-2,17,7,8,-1,2,-4,7,4,9,29,9,4,21,1,12,-3,7,-5,-1,-9,6,3,4,8,-4,18,13,27,-9,8,1,39,-8,13,3,31,25,6,4,-2,-1,-13,5,-9,-1,-30,-5,-25,13,-32,-5,-15,16,-15,0,-6,-7,-13,4,-7,23,6,3,7,27,15,-1,4,4,4,51,15,28,-3,17,-11,22,14,16,3,21,-2,-1,11,4,9,18,0,8,-15,11,25,10,0,-6,25,-9,9,-2,5,7,2,4,-4,7,7,4,10,-3,15,10,2,9,-15,10,-3,-4,17,-8,9,8,5,10,0,6,9,16,-5,5,-5,1,-23,14,-18,3,12,7,3,-12,27,2,3,9,2,9,-4,25,0,9,5,-4,11,-11,5,0,7,7,3,32,-5,8,-10,4,1,7,12,-4,14,7,26,11,3,24,-12,3,9,-4,19,-8,10,3,10,7,3,62,-21,12,4,18,-6,3,-6,-1,-8,-21,-5,-15,-12,15,-4,8,-23,-1,-6,-11,-5,-3,-6,8,-4,5,-9,-12,-15,0,-5,11,-28,-2,-5,-11,-7,0,-15,-5,-7,-86,-42,-30,-24,-13,-2,-14,-14,-53,-12,-25,-11,-48,-7,-22,-16,2,-6,45,12,36,1,9,4,22,16,46,4,29,15,5,5,-1,4,23,16,29,11,30,16,21,6,10,13,10,6,23,5,125,11,10,5,15,13,24,33,36,1,22,5,9,5,10,15,8,4,14,1,26,-9,21,8,10,0,6,-2,6,-7,-1,-8,5,-9,5,2,4,10,10,7,55,17,50,5,52,13,82,9,31,-18,3,-7,-4,-16,-15,-28,-5,-33,-17,-19,3,-7,8,-6,12,5,7,38,17,31,9,8,19,51,11,21,-1,49,-7,68,-33,103,-17,38,-48,68,-25,22,-24,15,-33,13,-44,11,-29,3,-37,-3,-12,-6,-7,-9,1,-3,11,-3,14,-12,11,-15,17,-11,5,1,-9,13,8,16,17,10,15,2,32,-10,27,-19,12,-21,7,-26,3,-47,-3,-37,8,-17,5,7,3,18,7,11,0,6,9,3,14,-1,7,-30,24,-12,-9,-10,5,-68,-4,-8,-17,-14,-39,-14,-58,-14,-20,1,-40,-9,-7,1,-27,-9,-19,-9,-24,-20,-5,0,-11,12,-16,8,-84,5,-37,5,-60,18,-22,12,-23,17,-24,25,-1,15,16,28,-6,31,-14,17,0,10,-7,13,-31,20,-32,-10,-32,22,-4,-3,-10,2,-37,26,-11,13,-2,8,16,5,9,0,8,-7,8,2,3,4,-4,9,3,16,18,9,7,0,-3,30,9,6,-2,7,-24,19,-42,55,-8,6,-8,39,-25,14,-24,27,-41,14,-39,5,-20,18,-10,15,-2,8,-25,-1,-27,-6,-14,-10,-8,-12,1,-9,-11,-3,-22,-1,-7,4,-9,12,1,12,17,11,-11,15,-16,-2,-2,7,9,21,9,6,18,3,27,-12,0,6,-19,27,2,11,-10,4,-5,10,-4,1,-2,4,8,17,22,17,1,5,8,7,8,-1,1,-16,7,-18,30,-2,4,4,-25,15,-1,26,10,7,24,-7,7,4,7,14,22,11,11,2,5,-4,6,3,5,13,-11,16,-24,3,-5,23,48,6,19,10,67,15,7,-5,31,5,20,17,9,-2,2,-10,13,0,19,18,18,29,12,6,12,0,3,5,-4,20,-20,-2,-8,3,3,27,-10,5,-15,-4,-19,-11,-18,-16,-1,-7,-6,-2,-40,11,-1,6,-14,12,-20,4,-15,8,0,5,9,6,-23,42,-12,35,-13,69,1,29,6,12,1,18,4,7,8,4,4,19,14,16,8,5,2,3,-2,4,7,7,4,12,4,4,7,1,6,16,10,5,4,12,11,7,5,10,0,14,41,14,7,6,11,22,17,16,4,14,11,7,-1,18,13,15,15,-5,6,4,-13,15,15,18,12,22,-15,16,-3,11,9,21,15,16,7,25,9,11,19,15,17,7,17,-4,16,6,19,-6,24,16,13,-1,13,6,-2,12,-10,16,7,7,30,7,7,10,-1,6,14,15,9,5,18,1,11,6,6,13,-31,-1,-9,-6,-13,12,-6,23,1,9,6,11,26,29,24,5,8,-14,14,2,-1,15,36,19,10,-9,18,-2,-1,-12,17,-2,11,19,11,1,9,7,-4,22,-13,3,-3,7,11,37,29,26,9,15,16,7,36,1,20,-11,8,9,-4,17,21,16,24,6,11,-7,35,-3,17,34,12,7,14,17,9,-2,22,14,24,-8,19,6,14,-2,8,-17,-7,-16,10,-2,3,-8,-2,-9,3,-19,22,-4,4,6,-6,14,81,23,13,25,13,7,8,11,5,23,9,13,9,2,11,-4,1,-5,27,-37,9,12,-4,26,3,19,15,10,5,-3,0,-6,9,-10,6,5,2,13,8,13,10,1,6,-8,-3,-20,-6,-5,-7,0,-1,-11,17,3,10,5,4,19,2,2,20,-3,8,20,-6,12,2,7,5,2,19,-6,12,-31,-3,-8,1,-6,12,7,17,31,3,11,45,30,11,2,7,24,-8,21,35,-1,26,9,4,-19,-22,-37,1,-13,12,18,31,6,0,14,13,12,13,-5,7,2,12,-10,-19,-16,-8,-15,8,-19,-6,-17,0,-9,38,8,9,49,31,5,23,-4,7,6,9,21,19,18,10,17,29,5,14,-6,37,3,18,-5,10,17,17,8,6,7,-36,49,16,15,13,-2,2,-5,17,16,-11,13,-8,3,-41,-9,-9,8,0,11,21,13,4,12,-4,14,0,17,2,4,17,1,6,6,3,24,9,19,-1,10,4,9,11,15,12,8,12,17,1,21,25,1,20,18,11,42,-13,19,-18,11,-12,29,-7,11,51,3,15,10,10,18,25,-6,11,-20,6,-3,21,17,30,17,3,10,-9,13,30,17,-4,7,3,15,9,2,11,-14,7,-22,-7,-27,3,-16,-17,2,-2,-14,-13,-7,-7,-19,7,-47,-10,-27,-2,-23,32,-4,24,13,9,9,16,1,20,-9,-16,-12,-7,-11,24,-17,46,-17,-32,-33,-23,-11,2,-19,14,-15,-1,-21,37,-28,24,-11,-1,-17,8,-9,5,-21,-23,-4,8,-28,-1,-27,5,-17,23,14,17,-8,15,3,-3,26,21,33,-34,25,-5,22,12,6,6,10,26,11,-33,9,13,20,35,17,-1,20,36,10,6,14,-7,14,10,10,0,5,-9,11,-3,14,-7,10,-17,1,-10,12,3,20,18,22,-5,17,-9,2,-6,11,-1,9,5,9,31,-4,15,14,9,-1,6,2,5,16,10,4,5,-1,7,-29,-8,-7,-2,-9,5,-10,12,-1,5,2,-3,19,5,14,-5,25,9,11,16,0,9,-9,-4,-37,6,-5,12,1,23,20,5,13,9,-1,20,-27,-1,-13,-8,1,-30,-15,-37,-6,-12,-10,-10,-16,11,-19,15,-12,0,-14,5,-4,6,-20,19,-23,11,-5,12,1,13,-10,22,-8,4,-7,21,2,20,18,31,-9,68,3,6,2,-14,25,-22,3,5,23,32,17,18,21,-1,16,-14,30,7,11,33,2,8,-10,15,10,20,9,5,-16,-2,-22,8,-7,19,-3,9,-12,7,-4,11,-1,6,13,-1,14,10,2,20,30,-6,7,9,10,5,3,5,-3,15,-20,7,0,17,12,0,14,6,3,25,-4,3,9,-3,8,10,4,8,-3,1,-11,12,-25,8,16,5,23,8,3,10,-11,14,-6,3,10,21,28,-7,8,13,18,19,3,10,-10,14,-1,-12,20,18,19,-5,17,6,12,8,5,13,-4,11,-18,3,-17,-3,-12,9,-1,11,3,9,-4,11,10,4,11,-4,12,7,6,10,3,29,-1,8,-29,14,-20,40,-25,7,-15,41,16,16,11,22,23,-12,13,-47,21,6,8,-8,18,-5,4,37,11,5,-8,15,-10,26,2,1,19,33,23,9,2,5,6,16,3,7,-1,9,-11,7,-3,16,33,11,-7,10,5,5,7,-4,20,-7,11,-31,19,9,11,23,-1,17,7,47,8,10,-1,-1,-9,-8,-6,-2,-32,18,-11,-2,-14,-17,-21,-11,-1,-1,-3,8,-11,13,-1,40,8,-13,18,29,3,12,11,45,9,-3,10,5,7,17,-1,16,6,6,16,9,10,10,1,25,22,5,24,26,1,10,16,1,12,7,1,12,-6,17,3,31,23,9,11,25,5,11,10,-2,3,-14,-1,-16,-8,-15,34,19,12,-12,26,1,13,3,1,2,6,0,10,-7,5,-11,1,-31,21,-5,5,-17,42,-13,14,-14,29,-36,27,12,9,15,3,-21,43,-46,49,-10,4,-23,1,-13,5,-23,-7,-15,8,-5,9,-24,10,-13,1,-7,-4,-3,-10,3,-7,-8,-2,-4,-8,1,-4,8,-3,-2,-6,-22,-9,-22,-13,-6,0,-11,6,-27,20,-21,8,-2,19,-22,14,-2,17,-9,17,-13,14,-11,3,-25,37,3,10,6,-1,14,4,5,6,9,17,-4,9,21,14,7,15,-6,10,4,7,11,5,-11,16,-43,32,-11,27,2,9,-18,17,-4,11,33,11,1,5,7,4,35,-8,5,5,7,-4,-5,9,-11,9,-3,9,3,12,7,0,4,9,-3,22,-6,12,-20,19,-5,2,-35,-4,2,-6,-11,-8,-20,1,-27,10,-15,-3,-45,12,-34,18,-4,-2,4,-7,-6,-2,-29,17,-18,19,-17,29,-18,9,-7,1,1,-5,10,-14,6,-2,-2,-5,-34,5,-15,10,-34,0,-15,16,15,2,-7,33,28,2,-11,20,-13,4,-3,13,4,2,1,12,-3,13,5,9,22,14,14,1,11,5,-8,5,-6,10,-14,8,-14,13,-7,9,0,14,19,13,16,2,4,12,9,2,6,6,-8,8,-16,9,-4,-1,-3,9,-10,1125,-30,16,-60,20,-8,8,-3,17,-9,6,-9,13,-16,6,-10,11,-13,18,-3,13,-4,4,-15,7,-19,4,-30,27,-54,22,-9,12,-54,24,-15,14,-3,15,-21,4,-26,10,-13,1,-8,5,-2,6,-10,4,-30,-2,-19,7,-20,-4,-32,4,-26,-4,-8,-5,-10,-11,-4,-13,3,-18,-4,-6,9,-9,-3,-6,-34,0,-16,-6,-20,1,-9,2,-8,10,-9,3,-16,-4,-27,2,-34,-14,-27,6,-10,-6,-10,-12,5,-9,-1,-3,-13,-10,-12,-5,-42,-7,-26,8,-17,-6,-13,3,-46,-19,-48,-7,-46,-24,-16,-3,-8,-5,-14,0,-6,-4,-8,7,-10,4,0,5,-10,2,-12,9,-8,-4,-3,5,-8,-1,-5,7,-67,28,-18,16,4,10,-3,25,-3,2,4,12,-6,10,1,62,8,6,7,1,-6,7,8,16,-6,19,-18,6,-22,-9,-14,3,-2,4,-9,5,-38,13,-18,2,-14,6,-26,-5,-20,8,-342,-335,-431,-430,-59,-279,-20,-7,-20,0,-4,-4,0,-7,-10,-12,-15,-5,-5,-12,-19,-10,-12,2,-14,-3,-16,-10,-18,-19,6,-15,-3,-14,-27,-16,-15,-17,-11,-31,-13,-26,-21,-18,2,-6,13,-11,12,-6,28,-22,-6,-18,-11,-19,3,-9,-21,1,-12,-3,-26,-34,4,-4,23,2,5,-2,1,-4,-2,-5,-38,-32,15,-21,18,-4,-11,-9,-11,-3,-10,-20,36,2,16,-2,25,-19,-1,-5,-22,-15,0,-4,5,-2,4,-11,-5,-16,-47,-31,-36,-8,-46,-33,-9,-11,1,-9,-22,-4,11,-33,18,-12,5,-15,-16,-15,-39,-16,-31,-2,-40,-23,-16,-12,-32,0,-6,-4,2,-2,-3,-6,-27,-25,-14,-4,-11,-10,-28,-9,-14,-20,-29,-23,0,-15,-14,-19,-21,-17,0,-5,6,-20,25,-17,17,-19,25,-9,15,-15,4,-12,-4,-32,-16,-7,-9,1,-1,8,-17,8,-34,-3,-18,8,-14,13,0,9,-10,7,-27,3,-17,-4,-4,-9,-24,-20,2,-7,18,-14,3,-10,-11,-10,-6,-17,3,-9,9,-5,-1,-14,-3,-10,-18,-12,-2,-10,-7,-11,-10,-6,1,-18,9,-7,-18,-9,-28,6,-13,9,-1,15,-23,20,10,17,-6,16,-21,8,-12,15,-35,-3,-25,15,-2,-4,2,-8,9,-7,-7,-9,-22,-6,-28,1,-39,-12,-13,-17,5,-2,-1,-4,-9,-7,-4,-10,-14,-18,-14,-2,-15,8,-18,-10,-3,5,-14,9,-14,-4,-10,4,-9,-4,-4,10,-9,8,-18,8,-5,15,2,2,-7,4,-9,-2,-3,7,-13,-3,-12,-12,-23,-7,-4,-7,-17,-4,-8,1,-2,-4,6,-13,-6,-5,-14,-3,-8,-12,-9,8,-9,2,-14,-7,-25,3,-2,-4,23,-11,5,-6,13,-3,5,-11,-8,-6,-3,-10,-6,-3,-4,-15,-6,-4,-2,-13,-10,-11,10,-12,-2,-6,-17,-11,-3,-8,-16,-12,-2,-6,-14,-3,-8,-12,-9,-1,0,-16,-7,-3,0,-3,5,-4,7,1,2,-4,-9,-16,-1,-13,-809,-9,-139,5,-107,-1,-34,5,-85,2,-385,1,-815,-15,-272,-9,-188,0,-123,5,-209,5,-17,-2,-18,3,-21,-5,-8,-8,-29,5,-9,9,-24,1,-6,4,-28,7,-35,-13,-26,-3,-13,-7,-7,-10,-64,0,-21,-6,-6,-5,-6,-14,-22,-11,-39,-17,-31,-3,-8,-6,-29,-9,-9,-12,-60,-22,-16,-2,-10,-8,-12,-1,-15,-9,-27,-9,-25,-12,2,-11,-28,-20,-13,0,-25,-23,-42,-14,-10,-13,-54,-36,-28,-15,-112,-85,-44,-28,-104,-76,-42,-44,-13,-40,-92,-64,-9,-2,-28,-17,-20,-6,-8,4,-23,1,-44,-16,-52,-32,-21,-5,-13,2,-31,-16,-2,-41,-27,-19,-16,-6,-38,-11,-42,0,-26,-5,-43,-66,-15,-32,10,-13,-1,-15,-8,-21,-11,-5,-2,-10,7,-5,55,-1,13,-6,12,-17,14,1,12,-8,1,-14,-15,-24,12,-2,64,14,8,-7,30,-9,33,-24,9,-18,1,-19,-19,-9,-7,2,-50,-28,-17,1,11,27,-5,9,-14,-13,-32,-5,-26,-14,-11,-11,-2,-18,70,-35,24,-85,8,-69,-2,-50,-4,-25,-7,-15,-8,-15,-18,-16,-61,-16,-48,0,-24,13,-49,-5,-55,-28,-14,-18,-20,-6,-9,2,-6,-2,-10,-9,-31,-11,-68,-36,-39,-46,-28,-23,-33,-1,-38,-25,-26,-8,-47,-5,-13,-7,-22,-5,-27,-1,-54,-22,-30,5,-12,-4,-34,0,-33,10,-45,7,-18,-2,-13,2,-30,-6,-41,2,-50,-7,-77,4,-50,-5,-110,-26,-33,-15,-17,1,-26,7,-51,28,-26,8,-47,29,-13,16,-43,13,-3,4,-37,-1,-78,10,-101,19,-19,-4,-29,2,-81,9,-129,-7,-136,8,-103,-6,-16,4,-145,-17,-63,-17,-139,-23,-136,-37,-98,-19,14,-23,5,-42,-2,-23,6,-12,5,-18,-2,-6,-19,-18,3,-15,-5,-12,-10,-10,1,-5,63,-14,6,-7,0,-10,-16,-33,1,-19,8,-10,37,-16,13,-11,30,-2,13,-9,13,-24,0,-23,-6,-13,20,-2,20,-32,6,-1,7,-11,-7,-14,2,-14,5,-12,8,-9,-2,-8,-16,-14,-49,-33,-26,-5,-47,-27,-28,-3,-30,-13,-13,-21,-2,-23,-15,-5,-32,-27,-11,-19,-8,-4,-9,-26,-10,-10,-44,-8,-50,-14,-22,-9,-18,-12,-35,-11,-13,-11,-21,0,-30,-23,-23,-13,-24,-25,-25,-17,-21,-7,-71,-41,-99,-47,-73,-31,-80,-29,-47,-21,-23,-4,-63,-24,-130,-62,-11,1,-7,5,7,4,-8,9,7,5,-4,2,-12,2,-28,-7,-19,-16,-18,-35,-12,-9,-164,-70,-105,-30,-147,-48,-139,-38,-61,-13,-3,5,-16,-2,-14,-12,-85,-29,-110,-15,-15,-8,-88,-28,-136,-57,-15,-3,-23,2,-15,-9,-51,-23,-90,-55,-23,-24,-23,-18,-11,-8,-30,-8,-70,-54,-34,-21,-31,-9,-46,-29,-28,-13,-6,-2,-49,10,-17,-1,-49,-12,-17,-1,-61,8,-20,8,-7,6,-30,9,-17,2,-153,-42,-17,-2,-3,2,-8,-9,-62,-31,-37,-6,-42,2,-28,-3,-99,-41,-20,-5,-18,1,-59,18,-59,28,-1,4,-40,30,-30,30,-22,6,-4,4,-8,15,10,10,1,10,-7,5,-32,4,-22,-5,-14,0,-34,30,-14,17,-19,-5,-7,-7,5,-12,-2,-16,-18,-18,-23,-11,-36,-5,-36,10,-58,32,-15,12,-24,27,-19,12,-18,7,-42,4,-86,26,-6,7,-53,26,-36,25,-11,1,-4,-9,-15,-6,-19,-1,-17,5,-17,-1,-36,16,-10,20,4,7,28,7,-19,48,3,24,6,6,24,11,28,41,10,3,6,-8,24,14,6,10,2,17,8,18,10,11,20,9,26,-6,13,12,0,9,8,12,20,15,12,2,8,7,0,9,22,3,6,11,-7,12,2,21,-3,14,20,8,11,12,24,2,13,38,-13,49,6,64,17,22,14,29,17,19,16,9,46,12,29,2,65,20,-5,7,10,15,25,15,6,9,18,53,-14,21,2,29,8,23,23,25,5,12,12,7,37,3,15,-6,0,7,-6,11,-1,20,-30,13,-1,10,6,15,17,13,16,-2,15,4,13,14,27,13,20,1,5,6,27,-3,21,-15,12,3,15,-7,2,-14,-7,-12,-9,0,-13,9,-15,-12,3,-11,-25,-1,11,-15,-8,-6,-14,1,-12,-9,2,-7,8,-5,13,3,9,-14,-12,-17,10,-2,-3,-37,7,3,17,20,21,13,16,2,18,-8,17,2,6,3,7,13,21,15,8,10,25,15,4,7,9,23,-1,28,27,53,0,16,17,28,-4,22,-11,25,13,43,-1,35,15,40,8,11,18,14,12,15,4,10,-12,16,2,7,7,6,-7,2,-48,80,-15,14,-23,95,-10,16,-4,12,-9,81,3,10,-1,18,-7,15,-3,89,-14,26,-12,39,-20,41,-12,46,-14,150,-5,7,-1,22,-16,62,-14,12,5,3,0,6,-12,16,-24,16,-31,64,-36,48,-19,11,-18,2,-10,14,-40,14,-43,8,-14,6,-26,20,-13,-2,-18,-7,-20,4,-24,-17,-34,-4,-22,-29,-19,-13,-13,-2,-29,2,-13,-2,-24,-12,-36,-7,-46,-1,-35,-7,-7,-18,-13,-18,-24,-16,-13,-4,-88,2,6,-11,69,-15,-16,-25,-45,-20,-24,-7,-6,14,9,21,-19,8,-16,-26,0,-15,-14,-17,-1,-16,-32,-39,8,-28,13,-8,3,-7,-8,-13,-18,-9,-15,7,-4,4,-11,-4,-7,-7,-5,2,-67,-69,-41,-36,-35,-13,-48,32,-70,18,-17,33,-12,-2,-22,-27,-45,19,-12,9,-30,42,-15,36,-1,10,10,-1,16,17,22,141,16,5,1,12,12,24,9,2,21,21,19,7,65,-4,17,4,19,13,35,-13,13,5,-8,27,8,15,30,16,66,5,-6,13,-1,9,3,8,15,14,5,19,0,36,14,42,5,29,11,21,13,14,25,15,20,3,17,-1,17,-6,3,-8,13,5,16,25,12,7,28,26,10,5,20,-3,7,3,4,7,-2,18,1,14,12,33,-5,24,0,15,9,42,0,28,10,26,-6,25,-1,44,7,21,19,23,12,36,4,25,-18,15,-6,17,1,47,-5,37,-13,12,-7,11,0,28,-32,5,-41,17,-5,3,-6,13,-20,8,-8,6,-11,19,-6,38,14,10,5,8,-15,9,-8,15,12,19,8,7,35,12,32,-8,9,-11,18,-9,52,-16,16,-3,6,4,-25,36,0,6,-7,21,-10,9,-10,30,-1,9,3,4,-22,5,-11,15,-11,1,-4,3,-4,6,-1,10,-13,21,-24,24,-6,12,-1,7,25,9,6,14,-6,8,-13,3,-21,11,-3,6,-21,14,-43,45,-8,2,-18,-12,-23,12,-8,0,-1,-5,-3,-2,-20,-4,-29,6,-98,43,-25,17,-34,-2,-17,6,-34,2,-35,16,-40,33,-27,18,-30,7,-39,1,-20,-3,-31,6,-27,-8,-20,2,-20,6,-13,8,-13,19,-7,38,-10,12,-42,31,-15,16,-19,14,-55,10,-60,19,-46,-8,-38,13,-14,0,-14,-14,-20,-3,-77,38,-17,12,-89,38,-35,9,-2,7,-34,10,-3,12,-7,9,-8,1,-18,-5,-21,6,-20,-9,13,-10,-1,-9,-8,-9,-18,-6,-34,-1,-26,7,-43,-2,-28,10,-57,0,-12,3,-8,-3,12,-6,21,-2,31,-15,9,-9,1,-6,-3,-12,-27,-24,-25,-16,-11,-14,-8,-4,-46,-12,-14,-11,-5,-12,-14,-17,-18,-14,-7,-11,4,-36,27,-62,47,-40,46,-14,14,6,59,-7,6,-4,3,-8,-3,-17,-43,-17,-63,-9,-11,-6,-111,9,-38,-9,-15,0,-13,-4,-42,-26,-11,-11,-11,-5,-16,-1,-5,2,-13,-3,-64,-42,-17,-36,2,-45,7,-9,3,-38,10,-26,1,-48,-12,-13,-3,-10,-1,-28,4,-19,-18,-68,-10,-19,-17,-17,-3,-13,-34,-46,-3,-11,-12,-10,-25,-11,-9,-17,4,-5,0,-14,-22,-20,-27,1,-23,11,17,30,0,20,4,8,16,16,31,14,7,8,13,46,-3,6,6,46,21,7,-10,30,-18,-1,-27,-16,0,-14,-14,-34,-6,-9,-25,-22,5,-7,6,3,23,-1,-2,-17,-13,-9,-36,-56,-12,-39,-17,-4,-17,3,-13,8,4,14,-5,21,-9,21,-1,17,7,35,19,37,24,6,-2,64,-17,-17,-13,-7,-7,1,-8,6,19,28,8,3,22,17,3,19,7,11,10,3,6,-12,4,-2,4,3,0,15,-7,9,-10,3,-26,43,-5,14,14,21,10,4,26,1,12,13,21,10,4,12,-14,21,-10,1,-11,-10,-3,-8,-21,-13,-21,-2,-12,9,-37,-41,-19,-30,-6,-23,-15,-17,-16,-10,-34,-15,-16,-28,-9,-8,-9,-37,-27,-28,-29,-10,-34,-1,-10,4,-18,19,-18,6,-16,1,-7,-4,-3,-11,-11,-13,-14,-12,-6,-14,-7,-9,-13,-6,-16,-1,-13,4,-9,4,-7,9,-21,-5,-8,-5,-5,-21,6,-63,-6,-17,-2,-35,-15,-28,-17,-11,-15,-3,-39,0,-12,-7,-60,-15,-16,-7,-7,-7,-4,-28,5,-16,29,-53,4,-28,-18,-65,-10,-19,-3,-31,4,-31,-21,-76,-31,-37,-27,-45,-17,-13,-19,-42,-17,-19,-41,-60,-26,-23,-53,-30,-15,-18,0,-10,6,-15,46,-62,15,-53,3,-28,11,-34,3,-40,-6,-27,-8,-17,-17,-25,-67,-69,-9,-19,-3,-14,2,-27,9,-25,51,-78,44,-118,27,-59,127,-202,26,-53,5,-26,6,-7,18,-62,15,-129,0,-75,4,-65,-2,-27,-7,-28,-13,-26,3,-43,-15,-55,-9,-60,-12,-36,-23,-42,1,-7,-13,-37,-25,-47,-34,-57,-48,-58,-81,-78,-16,-33,-55,-85,-26,-58,-16,-24,-21,-24,-60,-49,-38,-26,-108,-59,-50,-22,-34,-11,-26,-17,-93,-35,-92,-29,-6,4,-35,-5,0,-8,-27,-7,-90,-10,-87,10,-58,13,-16,11,18,6,20,18,-15,10,-9,2,-25,-6,-21,-11,-34,19,-16,18,-3,-2,0,16,-7,24,-12,4,-18,14,-15,20,-5,18,-20,23,-8,18,-7,24,-1,13,5,10,-12,12,-7,29,-38,96,-2,29,-11,18,-29,19,-31,33,-58,80,-29,62,-6,32,4,28,7,32,7,2,12,21,7,87,-2,20,-12,38,-1,49,2,8,-8,20,-1,9,5,28,12,31,21,33,3,19,-3,21,4,15,8,11,3,11,-7,8,-20,13,-29,29,-25,54,5,55,-2,18,-12,16,-31,23,-8,15,-3,13,4,13,13,9,12,13,4,10,-10,25,-17,15,-7,12,0,11,19,34,-7,16,-8,10,-14,39,-2,14,10,34,13,24,7,44,9,28,17,25,29,30,19,26,15,32,-5,34,8,36,87,125,0,18,-7,30,7,14,3,17,-26,43,-4,22,1,21,-7,21,17,64,20,28,3,24,13,30,12,17,15,15,3,15,-2,15,8,23,46,27,38,12,23,16,20,20,7,13,6,18,-1,19,-14,30,-19,33,-4,28,11,30,16,25,0,18,12,30,7,37,9,16,6,34,16,41,31,53,35,26,34,53,14,18,35,69,-1,14,6,9,9,11,22,10,16,32,62,29,-1,10,-11,12,1,9,12,10,29,11,3,3,-3,9,-13,8,-1,21,25,36,25,8,14,29,0,11,4,5,29,-3,10,4,2,12,17,8,6,8,9,2,-1,20,-5,11,8,15,17,11,-16,12,4,54,8,10,25,0,5,-10,17,4,7,11,6,19,-10,3,-1,15,14,14,-13,17,-11,3,-23,1,-27,-14,-8,1,-6,7,-13,-13,-7,-14,-31,-9,-14,-34,3,-32,-13,2,-30,-8,-12,-12,-20,-10,-19,3,-8,9,-9,-2,-7,-6,-5,-18,3,-11,-10,-7,-7,-9,-4,-29,-4,-12,-57,-47,-14,-20,-24,-26,-15,-31,-18,-23,-12,-22,-1,-8,13,-6,8,-8,0,-24,-21,-6,-4,2,-10,14,0,12,-17,5,-41,-29,-24,0,-13,6,-16,-13,-19,-6,-31,1,-29,-14,-27,-24,-9,-15,-75,-74,1,-32,-28,-26,-8,-18,-19,-10,-34,-3,-58,-28,-34,-23,-3,-4,5,-7,-30,-38,-15,-6,-27,0,-35,9,-36,28,1,6,5,4,9,2,11,13,4,10,10,2,3,5,-10,21,-1,7,8,27,12,4,6,52,19,24,13,9,11,3,40,71,23,12,12,1,18,30,10,4,5,7,5,10,-15,21,0,12,4,8,19,19,53,14,71,9,34,-1,32,4,5,37,-1,31,16,31,8,6,14,3,1,5,-3,6,-20,18,-2,9,11,24,15,19,37,26,37,32,47,49,26,20,2,13,5,10,32,33,7,20,29,20,4,11,24,15,8,10,2,5,-7,7,0,10,13,18,14,11,17,26,26,50,66,84,25,26,43,20,17,4,17,15,35,8,-10,10,17,29,-9,5,-2,6,6,20,1,33,17,22,9,3,12,2,14,-7,17,-21,6,-19,1,-26,6,-13,-3,-24,-7,-23,4,-10,11,-4,6,-19,20,23,23,2,17,12,9,1,25,-1,31,12,-3,7,3,13,17,15,-2,8,2,5,21,10,15,15,13,16,-4,16,-5,3,-2,25,2,5,32,8,8,-3,13,-16,8,-4,75,-11,14,9,-1,17,7,8,12,8,11,1,20,22,15,2,27,-11,8,-7,3,-8,2,-18,-11,-17,-16,-8,-4,-10,3,-8,-1,-6,-20,-7,-5,-6,5,-6,-6,-11,-15,-3,-19,9,-14,-2,-4,-18,2,-16,-14,-15,-16,-4,-8,-8,2,-10,3,-2,0,-7,-10,-10,-13,-4,-16,3,-11,-7,-2,-7,0,-9,10,-19,13,-1,8,-14,21,-12,18,-6,15,2,16,-11,0,14,-11,38,8,8,9,3,23,-4,3,16,-1,23,5,7,10,4,34,-8,12,13,2,16,8,15,11,2,18,-7,7,10,13,3,10,-3,16,4,12,15,0,10,12,8,14,1,6,-5,26,-1,18,9,-3,7,6,29,16,18,9,54,8,9,38,27,23,7,7,-4,14,1,13,13,13,4,11,0,38,-9,9,1,26,10,52,0,73,-14,45,-14,40,-18,4,3,-16,10,3,16,30,19,32,1,19,-3,9,3,7,8,16,4,66,-15,20,0,27,-5,33,7,9,7,6,10,31,24,14,22,63,50,19,11,22,6,19,-1,34,-11,7,8,-2,3,15,6,15,-1,18,-6,13,-13,25,10,20,1,70,-27,43,-5,25,-16,7,3,50,2,38,-18,47,-9,42,-12,40,-25,37,-30,20,-25,37,-15,27,-16,11,-2,4,-9,0,-7,7,-10,38,-13,46,-23,21,1,5,11,15,1,5,4,-20,21,-13,33,21,9,-1,4,-5,7,-14,6,-6,9,0,4,9,15,7,6,38,6,-8,54,17,19,19,7,48,-27,22,1,6,4,17,1,20,-9,11,-17,3,-15,-5,-13,3,-9,18,2,0,16,7,4,23,-3,4,-10,17,-9,20,9,14,-20,53,-26,23,10,23,14,75,0,17,12,60,1,6,-3,31,9,30,4,6,-6,15,-6,10,4,62,-12,22,2,11,6,33,-1,31,-8,10,8,30,2,16,-9,24,-6,5,-11,28,4,5,-3,2,-5,32,-6,3,3,23,3,24,-4,31,1,30,10,26,-13,49,-16,21,-3,36,6,15,10,22,40,7,3,9,12,-8,12,-52,15,-8,10,-6,27,-7,11,-11,3,-8,8,-3,14,-5,6,-18,0,-36,14,-26,-4,-43,3,-16,-2,-8,-10,-44,0,-40,18,-12,-5,11,-31,16,-16,23,-6,9,-19,0,-14,-11,-14,-18,-8,-24,6,-12,20,-15,4,-23,-31,-5,-2,-28,6,-8,12,-22,7,-4,2,-4,9,-5,2,-20,-3,-26,5,-38,22,-24,24,-20,13,3,12,8,9,22,13,8,-3,4,9,-33,14,-36,2,-19,26,-10,6,-52,4,-20,-18,-24,-3,-30,13,3,4,3,13,-4,13,16,18,14,8,36,3,24,-2,7,-9,5,0,12,8,17,2,10,7,10,16,-18,11,-4,47,14,7,-13,15,-20,35,-7,47,35,85,-7,14,-11,12,-10,2,-27,-6,-11,1,-17,13,-32,-6,-28,-33,-11,-7,-11,-1,-17,0,-32,7,-19,8,-30,1,-21,-10,-25,2,-25,-12,-18,-22,8,-4,-1,-9,-7,-13,-9,-7,-8,-1,-13,7,-11,-1,-48,-20,-31,-5,-13,1,-8,17,12,13,-16,12,-8,15,-15,13,-23,-3,-24,6,-45,-20,-46,-14,-31,-8,-29,-2,-15,5,-6,11,-11,10,-32,-5,-29,5,-12,10,-3,9,-10,-2,-8,-7,-14,-4,-46,4,-11,3,-24,21,-5,11,-1,12,3,6,7,5,19,5,2,3,-10,36,-2,19,9,96,20,31,56,41,-2,2,-36,1,-46,-12,-28,-2,-109,6,-84,-11,-33,-8,-80,-31,-112,-34,-28,-4,-77,-1,-82,5,-82,-3,-127,14,-46,-6,-30,-8,-83,-9,-37,-10,-26,-3,-20,2,-18,16,-24,-4,-26,-15,-162,-76,-87,-29,-32,2,-13,-8,-2,-7,-11,-11,-63,-38,-28,-24,-23,7,2,9,-2,14,-9,-4,-9,-11,-10,0,-9,8,5,14,9,9,5,25,-26,27,-18,-5,-5,1,-2,4,-18,-6,-13,-11,7,-32,6,-9,12,-5,-5,-35,3,-8,-12,-16,-13,6,-25,30,-14,4,-19,0,-19,-1,-16,-11,-5,-6,-7,-23,-34,-4,-25,3,-9,5,0,9,-5,8,-15,7,-24,-1,-19,7,-3,4,4,3,-1,6,-18,32,-12,10,-32,6,-8,1,-29,-14,-31,-5,-31,-19,-19,-2,-48,4,-27,-7,-57,-3,-52,4,-40,9,-16,6,-22,17,-5,9,4,10,14,4,-17,24,11,9,-2,13,-19,2,-8,7,-32,1,-8,3,-13,9,-4,21,-35,12,-21,30,1,10,-50,32,-10,11,-8,22,-4,30,-13,5,-25,24,-19,0,-20,8,-3,17,-6,6,-6,-1,1,-9,-9,-6,-32,1,-7,9,-1,13,-6,15,-15,-5,-10,1,-11,6,0,10,-40,14,-29,-7,-29,9,-25,17,-104,-3,-28,2,-50,11,-45,-10,-48,-5,-36,-21,-31,-24,-26,-38,-15,1,0,9,40,53,31,24,24,10,38,25,17,18,-11,5,-11,-2,-89,-35,-18,-14,-48,-26,-40,-29,-19,-4,-4,15,-17,-5,-14,-19,22,-3,-3,-11,-49,-40,-21,-35,-21,-10,-20,8,-1,8,15,18,20,4,-22,45,6,19,2,35,21,37,11,49,33,6,43,41,9,21,9,36,52,23,10,16,-1,15,7,8,19,7,8,-1,7,-8,16,10,0,4,-7,1,-4,7,1,17,5,14,8,10,17,10,18,0,31,7,31,24,15,15,20,6,37,35,44,10,47,27,26,3,5,6,-1,5,-8,8,-16,8,-3,6,9,18,75,9,25,-1,42,-10,15,7,35,7,14,6,39,-4,2,5,-6,34,-41,21,-44,12,-178,6,-61,-3,-8,-1,-1,-5,-36,-1,-97,-11,-36,-9,0,-7,-21,-12,-46,-8,-39,-18,-65,-20,-30,-13,-40,-31,-11,-12,-8,-15,-23,-19,-73,-48,-36,-7,-30,-12,-16,-1,-16,-7,-58,-33,-34,-30,-14,-6,-12,1,-25,-10,-33,-26,-41,-14,-15,-15,-10,-27,-10,-17,-20,-22,-29,-18,-25,-7,-25,0,-6,6,-10,-2,-24,-10,-24,-4,-19,1,-12,8,-11,-1,-39,-27,-34,-35,-26,-18,-144,-56,-43,-13,-57,-7,-42,5,-22,-6,-34,-4,-49,-13,-16,0,-7,6,-31,8,-47,-3,-71,-12,-58,-22,-69,-56,-68,-37,-10,-10,-32,-19,-73,-19,-63,-9,-101,-27,-42,-16,-21,5,-20,-7,-70,-35,-20,-4,-36,12,-32,16,-20,-3,-12,-6,-20,5,-70,38,-109,68,-11,-22,-9,-5,2,-19,-40,-21,-78,-24,-37,-18,-32,5,-9,9,1,6,11,5,15,17,9,33,4,5,25,7,18,10,14,13,1,7,-17,23,-13,24,-2,9,23,12,3,6,-5,7,7,8,21,1,10,14,27,19,29,53,19,12,-4,10,-31,28,-52,31,-18,5,-24,-4,-29,-17,-5,-8,-8,-2,-46,13,-27,-26,-24,-6,-16,-9,-5,-14,-13,-8,-15,-3,-13,6,-10,-1,-6,-21,-8,-4,-18,-2,-12,3,2,11,-7,3,-28,-28,-10,-1,-22,10,-8,12,-4,1,-21,-7,-24,-23,-45,-7,-36,-12,-31,-24,-43,-4,-12,-8,-25,-9,-43,-6,-19,-10,-26,-2,-37,2,-17,-3,-55,-19,-104,-26,-40,-14,-30,-5,-37,2,-30,-2,-56,-10,-19,3,-64,28,-38,34,-24,29,-6,14,8,6,24,10,3,6,46,24,15,5,13,11,32,17,38,17,32,22,12,2,30,17,34,9,26,12,4,6,72,53,39,9,21,12,8,14,10,10,35,19,18,21,55,18,21,15,21,3,20,13,38,33,32,15,29,20,32,32,38,27,25,13,24,26,50,35,19,26,13,13,10,2,16,13,3,6,30,14,52,43,13,1,94,57,25,8,6,10,40,24,132,67,151,57,34,9,14,13,79,18,16,5,4,6,52,9,53,5,3,5,7,3,74,19,61,5,9,8,18,7,44,2,29,8,12,0,4,8,98,20,40,16,6,4,-3,7,7,4,52,12,18,0,60,17,35,16,61,34,37,10,21,3,0,14,8,12,7,3,14,-2,23,-15,16,1,17,8,3,12,10,6,47,9,6,13,-75,-12,-7,-5,-10,-2,-14,8,-13,3,-2,11,-8,-7,-19,-2,-1,-5,-7,2,-6,-2,-6,6,-6,1,-4,-4,-7,5,-29,-6,-5,4,-8,-1,-1,8,-7,-3,3,4,-2,2,-8,-1,-18,4,-15,0,-30,-5,-4,-3,-8,-1,-1,3,-13,-2,-12,-16,-10,4,-4,-10,-22,-3,-3,-4,-26,2,-18,7,-16,13,-3,8,-17,0,-4,-4,-13,2,-9,10,-16,4,-4,7,3,14,-4,9,-10,10,-7,-1,-9,18,-50,16,-18,4,-24,-1,-17,8,-11,1,-20,-3,-13,2,-12,-4,-22,-2,-14,2,-29,-6,-21,1,-14,-4,-23,6,-18,-3,-14,-8,-24,1,-7,-4,-28,14,-35,-6,-30,10,-19,-10,-7,2,-17,-4,-6,2,-40,-3,-10,5,-3,6,14,10,-3,5,-17,-1,-4,3,-11,-6,-36,-6,-15,-8,-100,-9,-10,-4,-10,7,-7,19,-5,2,-3,5,-13,6,2,5,-10,2,20,12,0,15,-19,-5,-4,4,-3,15,-14,2,-3,5,-5,-1,0,-7,-7,-3,-3,3,2,12,-5,51,-8,4,-28,-6,-10,8,-22,-9,-8,-6,-62,-12,-27,-16,1,-3,-9,-2,-12,-8,-33,-2,-9,-7,-10,-2,-7,2,-9,-8,-23,-7,-5,-6,-19,-4,1,-7,-18,-9,-20,-14,-7,-4,-7,3,-24,-22,-21,-7,-15,-12,-16,-5,-24,-5,-35,-1,-8,-4,-7,4,-25,-6,-6,2,-20,-12,-39,-8,-9,1,-8,13,0,4,-3,2,-39,-1,-78,-24,-9,5,3,8,-2,9,5,27,17,10,-6,5,-81,-11,-14,13,1,4,-10,-3,-2,-4,-12,0,-11,5,5,10,-21,-8,-8,1,12,17,2,10,-11,11,4,7,0,11,-20,0,4,9,9,9,1,5,-4,5,-27,5,0,-5,-7,0,-8,6,-8,-4,-16,-1,-8,-3,-3,6,-17,3,-7,6,-48,-5,-4,12,-17,8,-8,11,-23,1,-21,-5,-5,-3,-16,2,0,10,6,1,-2,8,-16,2,-1,-6,-6,-3,-13,15,-17,5,0,15,-5,7,-1,10,13,24,-31,5,-7,7,-9,2,1,13,-9,11,-23,-1,-6,-4,-60,2,-1,10,-17,-3,-15,-6,-1,-5,-16,-3,-10,3,-3,-6,-10,-1,-6,4,-39,6,-27,-12,-6,-19,-10,-1,-1,-7,11,-10,-6,-17,8,-13,-2,-4,5,-6,16,-9,4,-9,-11,-4,-34,-3,-17,-7,-5,1,-16,-5,-16,-10,-9,10,-6,15,-3,0,-2,8,-27,42,-10,9,-12,6,-32,42,-7,20,21,29,0,13,-20,5,-6,10,-7,1,-18,18,-30,0,-39,-7,-80,-4,-32,7,-25,19,14,32,14,3,24,-1,7,5,17,-3,10,4,-4,4,6,6,-1,5,-9,25,-23,3,-70,-7,-167,56,-15,1,-20,11,-20,1,0,22,-5,2,-30,-8,-103,4,-90,-5,-29,19,-48,1,-93,-17,-6,-14,-8,2,-9,-9,-24,-2,-10,6,-34,-16,-25,-1,-2,-5,9,-25,-4,-11,-7,-5,-32,-5,-15,-6,-32,-6,-31,-2,-16,2,-17,-7,-18,9,-14,-13,-14,-2,-34,-1,-18,3,-85,-2,-24,14,0,4,7,8,-1,9,7,17,-2,10,-12,17,-4,14,-11,16,-7,4,-71,6,-15,-4,-17,1,-63,11,-29,-2,-28,3,-2,2,-25,-2,-66,2,-43,5,-24,-1,-26,6,-5,5,4,23,-10,12,-30,12,-17,2,-35,-7,-26,3,-15,6,-32,-1,-23,-16,-13,-3,-21,5,-60,4,-5,2,-11,12,-38,3,-32,19,-26,7,0,6,-7,6,-39,22,-3,11,-1,20,-9,15,2,8,16,8,-7,13,3,10,-3,6,9,3,1,12,-67,216,-23,21,-25,77,1,16,-28,80,1,15,8,12,-38,3,-103,46,-32,-1,-25,-13,-44,-3,-68,16,-27,15,-1,-385,-14516,1,-1707,-3,-2393,1,-669,3,-2687,-2,-4219,2,-406,-4,-347,5,-660,0,2,-5,-18,-6,-43,-35,-5,-15,34,-9,18,11,4,-1,10,-3,9,-8,2,-10,-6,-10,-33,-16,-9,-2,7,-8,63,-32,6,-6,8,-29,-1,-32,11,3,0,12,5,3,14,-1,23,-18,10,0,0,-11,-20,-26,-6,-15,43,-36,15,-3,9,7,-7,14,-13,6,-12,11,1,4,30,23,10,12,29,8,32,-3,25,-18,21,-7,-5,-14,-11,-12,-10,-4,-3,-8,19,-57,36,-30,15,-3,24,-23,-8,-18,-12,-12,-33,-11,-10,6,-8,11,-16,2,-23,-2,3,-7,28,-4,6,-9,13,-28,1,-36,5,-10,9,-7,-2,-4,-29,-10,-26,7,-10,-1,-20,32,-11,9,-30,4,-2,9,-7,1,-64,-18,-14,5,-17,-11,-11,-19,1,-15,11,-6,5,3,7,16,24,1,7,-5,3,-19,-12,-11,-10,1,-2,-5,5,-14,19,-14,42,7,31,11,7,14,18,1,6,-5,-7,-12,3,-21,16,-9,6,-14,26,-18,31,-5,33,-22,19,-4,15,-8,25,-22,12,-16,-20,-18,-3,-13,-12,-5,-57,19,-11,-16,-6,-3,-12,0,-11,5,-27,-7,-4,-10,1,-17,-5,-13,2,-26,14,-22,11,-28,22,-13,12,8,10,1,18,-16,26,-11,23,-18,8,-7,5,-13,11,-7,19,-2,-21,31,-33,26,-30,18,-34,36,-3,9,0,12,9,6,8,-1,7,4,13,12,-3,6,-5,0,-4,12,4,6,16,4,8,-4,30,-4,10,-11,13,-25,11,-5,-1,-14,-7,-9,5,-14,0,-25,22,-28,17,-5,4,-7,41,-36,49,-20,7,-13,-5,-10,-2,-19,6,-12,-4,-5,-19,-11,-29,-3,-29,-8,-4,-12,0,-12,-11,-13,-7,-14,-5,-18,4,-11,-6,-17,-4,-5,-13,-6,-42,-38,-2,-23,3,-8,14,-13,-3,-10,10,-20,-7,-20,-13,-7,-15,-22,-22,-21,15,-19,11,-6,18,-2,18,-8,23,-15,5,-10,-3,-8,-27,-8,-17,13,-15,-12,-19,-8,11,-7,12,-19,4,-25,-3,-10,10,-13,22,-14,4,-7,-7,-22,-15,-8,28,-9,7,-26,20,-15,2,-9,1,-43,-12,-8,-87,-22,-19,-13,-2,-6,13,-4,8,2,10,-4,5,-5,-21,-19,-14,-3,-28,10,-61,40,-14,1,19,-26,-34,-48,-19,-34,-10,-32,-24,-9,-16,-1,-5,-4,-5,-15,5,-13,-15,-4,-27,-28,-43,-1,-54,20,-39,56,-38,-15,-8,2,22,42,-18,26,-8,36,18,28,24,22,2,8,-5,25,3,10,17,-6,8,-15,-2,-53,-18,-13,-17,-2,-8,-6,-1,-11,71,-90,8,-1,52,-38,10,-4,7,2,11,14,8,2,2,33,-6,5,2,11,21,3,13,6,2,5,-7,11,-31,15,-25,0,-20,5,7,14,-32,26,5,21,19,33,54,37,33,11,7,-2,-3,-5,-36,-27,-26,-60,28,-14,42,-34,13,-15,11,-3,12,10,2,9,11,18,30,30,-26,33,-2,8,5,1,15,21,4,12,15,16,-14,18,19,35,1,40,36,41,-6,5,-22,9,-24,0,5,14,-1,18,8,10,17,8,14,1,25,9,-15,5,-4,9,-2,20,5,6,2,11,-25,16,9,20,5,15,-1,13,-6,10,-20,-4,-12,6,-11,35,65,-2,17,6,2,7,-1,9,-24,21,0,10,10,7,2,12,-19,10,-4,6,-8,49,-14,25,-21,13,-30,7,-25,14,-13,-1,-3,-7,3,-7,21,-5,8,-7,2,-11,13,-28,-1,-16,-34,-1,-15,-21,-25,-11,-34,-24,-9,-23,-24,-10,-8,-19,-10,-11,-7,-2,-14,-64,-51,-19,-52,-3,-60,-29,-50,-35,-67,-89,-86,-106,5,-15,29,-1,29,-6,44,10,35,17,61,18,16,8,29,2,-6,-13,-33,-22,-73,-14,-46,-24,-42,1,-39,11,-29,-15,-16,8,49,102,135,157,75,60,17,46,34,56,31,30,-5,29,7,4,22,-47,-41,-97,20,-16,30,24,23,42,1,12,7,16,3,27,28,12,31,18,5,8,2,11,-9,10,-3,8,28,0,16,-4,14,2,4,9,22,12,-9,3,-18,0,-10,5,-8,10,4,16,-7,10,-24,5,-2,4,8,19,-3,9,-4,4,-18,1,-17,15,-5,20,21,8,15,-8,17,9,1,15,-13,11,-10,44,0,10,5,5,-11,1,-35,-12,-15,-19,9,-3,-3,-20,-25,-5,-4,4,0,5,-30,35,8,9,15,9,29,11,-11,26,-24,0,-49,-9,-43,-23,-6,-10,4,-25,20,-10,9,-12,22,-7,-5,-28,-7,-17,-12,-6,-25,0,15,25,-17,26,-41,11,-8,7,0,9,9,18,-28,7,-33,-3,-60,-15,-11,22,-16,17,-19,7,-31,23,-27,7,11,18,-1,2,-12,-1,-19,-10,-53,-39,-22,-9,-30,-2,-19,5,-27,-7,-18,-1,-28,3,-34,-2,-30,4,-17,6,2,18,-33,-8,-34,-2,-15,4,-13,10,-16,5,-10,0,-13,-10,-17,-6,-38,4,-12,7,4,4,-14,7,-52,10,-15,-8,-7,0,-4,4,-27,-2,-22,-6,-54,3,-27,-4,-21,7,-36,-2,-39,6,-26,0,-70,13,-21,12,-35,10,5,17,-39,10,-98,35,-12,3,-4,-6,-17,-5,-24,5,-3,9,-43,10,-19,10,-20,-3,-15,4,-18,12,-97,42,-14,6,-14,1,-26,18,-8,-2,-18,8,-19,-7,-14,2,-15,17,-14,5,-64,-1,-15,-9,5,-10,13,-5,17,-16,27,-9,11,-10,-7,-32,-10,-4,-9,-40,-21,-15,16,-20,-6,-21,-8,-15,-28,-14];
  const UsBorder = {
    pts: null,
    box: null,
    build() {
      const pts = [];
      let x = 0, y = 0;
      for (let i = 0; i < US48_STEPS.length; i += 2) { x += US48_STEPS[i]; y += US48_STEPS[i + 1]; pts.push([x / 1000, y / 1000]); }
      this.pts = pts;
      this.box = [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
    },
    contains(lon, lat) {
      if (!this.pts) this.build();
      const b = this.box;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) return false;
      let inside = false;
      const p = this.pts;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1];
        if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
      }
      return inside;
    },
    outside([lon, lat]) {
      if (lat > 33 || lat < 14 || lon < -119 || lon > -86) return false;
      return !this.contains(lon, lat);
    },
  };
  const feat = () => true;

  const inRing = (p, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const inGeom = (p, g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(P => inRing(p, P[0]) && !P.slice(1).some(h => inRing(p, h)));
  const metres = (a, b) => {
    const r = Math.PI / 180;
    const h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2;
    return 12742017.6 * Math.asin(Math.sqrt(h));
  };
  const objects = x => x?.objects || x || [];

  async function getJson(url) {
    for (let tries = 0; ; tries++) {
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), 30000);
      try {
        const res = await fetch(url, { credentials: 'include', signal: stop.signal });
        if (!res.ok) throw new Error(`Waze said HTTP ${res.status}`);
        return await res.json();
      } catch (e) {
        if (tries >= 2) throw e;
        await new Promise(r => setTimeout(r, 1500 * (tries + 1)));
      } finally { clearTimeout(timer); }
    }
  }

  // Returns { published, source: 'phone', rows: [...] }. progress(text) is called as it goes.
  async function scanTexas(progress) {
    const ses = await getJson('/Descartes/app/Session?language=en');
    if (!ses.userName) throw new Error('Not signed in to Waze.');
    const managed = (ses.areas || []).filter(a => a.type === 'managed').map(a => a.geometry);
    if (!managed.length) throw new Error('Waze did not send your managed area.');
    const pts = [];
    const walk = c => (typeof c[0] === 'number' ? pts.push(c) : c.forEach(walk));
    managed.forEach(g => walk(g.coordinates));
    const lons = pts.map(p => p[0]), lats = pts.map(p => p[1]);
    const box = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];

    const tiles = [];
    for (let y = 0; y < GRID.ny; y++) for (let x = 0; x < GRID.nx; x++) {
      const w = GRID.w + x * GRID.step, s = GRID.s + y * GRID.step;
      if (w > box[2] || w + GRID.step < box[0] || s > box[3] || s + GRID.step < box[1]) continue;
      tiles.push([w, s, w + GRID.step, s + GRID.step].map(n => n.toFixed(5)).join(','));
    }
    const found = new Map();
    let next = 0, done = 0, failed = null;
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (next < tiles.length && !failed) {
        const bbox = tiles[next++];
        try {
          const j = await getJson(`/Descartes/app/Features?language=en&mapUpdateRequestFilter=3%2C0&mapComments=false&editableAreas=true&bbox=${bbox}`);
          for (const u of objects(j.mapUpdateRequests)) found.set(u.id, u);
        } catch (e) { failed = e; }
        progress(`Scanning ${++done}/${tiles.length}`);
      }
    }));
    // A half-finished scan would look like URs were closed, so keep the old list instead
    if (failed) throw new Error(`${failed.message}. Old list kept.`);

    const urs = [...found.values()].filter(u => {
      const p = u.geometry?.coordinates;
      return p && u.open && !u.resolvedOn && managed.some(g => inGeom(p, g)) && inRing(p, AREA) && !UsBorder.outside(p);
    });

    const sessions = new Map(), users = new Map();
    for (let i = 0; i < urs.length; i += 100) {
      progress(`Comments ${i}/${urs.length}`);
      const j = await getJson(`/Descartes/app/MapProblems/UpdateRequests?ids=${urs.slice(i, i + 100).map(u => u.id).join(',')}`);
      for (const s of objects(j.updateRequestSessions)) sessions.set(s.id, s);
      for (const u of objects(j.users)) users.set(u.id, u);
    }

    const me = ses.userName.toLowerCase();
    const home = ses.homeLocation?.coordinates || null;
    const role = c => {
      const id = Number(c.userID), u = users.get(c.userID);
      if (id === MAP_TEAM || (id <= 0 && isMapTeamText(c.text))) return 'system';
      if (!u?.userName) return 'reporter';
      if (u.userName.toLowerCase() === me) return 'me';
      return u.rank >= 1 && u.rank <= 5 ? 'editor' : 'reporter';   // rank 0 is a level 1 Wazer
    };
    const rows = urs.map(u => {
      const s = sessions.get(u.id);
      const cmts = (s?.comments || []).slice().sort((a, b) => a.createdOn - b.createdOn);
      const roles = cmts.map(c => [role(c), c.createdOn]);
      const prefs = [u.avoidTolls, u.avoidPrimaries, u.avoidTrails, u.avoidFerries, u.avoidDangerousTurns, u.hasEv];
      return {
        id: u.id,
        t: u.driveDate,
        ty: u.type,
        type: TYPES[u.type] || String(u.type),
        desc: String(u.description || '').slice(0, 400),
        cc: String(cmts.length),
        rc: roles.filter(c => c[0] === 'reporter').length,
        lon: u.geometry.coordinates[0],
        lat: u.geometry.coordinates[1],
        dist: home ? String(Math.floor(metres(home, u.geometry.coordinates) / 1609.344)) : '',
        cm: roles,
        rep: cmts.filter((c, i) => roles[i][0] === 'reporter').map(c => String(c.text || '').trim()).join('\n').slice(0, 800),
        by: u.createdBy > 0 && u.createdBy !== MAP_TEAM ? u.createdBy : 0,
        sig: u.os && u.vehicleType != null ? JSON.stringify([u.os, u.vehicleType, u.reporterLanguage, prefs]) : '',
        track: (s?.driveGeometry ? 1 : 0),
      };
    }).sort((a, b) => a.t - b.t);
    findDupes(rows);
    return { published: Date.now(), source: 'phone', rows };
  }

  // Same reporter and either within 50 m and 3 h, or back-to-back report numbers. Marks every one but the keeper.
  function findDupes(rows) {
    const same = (a, b) => (a.by || b.by ? a.by === b.by : !!a.sig && a.sig === b.sig);
    const groups = new Map(rows.map(r => [r, [r]]));
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length && rows[j].t - rows[i].t <= 3 * 3600e3; j++) {
        const a = rows[i], b = rows[j];
        const apart = b.t - a.t, m = metres([a.lon, a.lat], [b.lon, b.lat]);
        const backToBack = Math.abs(a.id - b.id) <= 3 && apart <= 5 * 60e3 && m <= Math.min(5000, Math.max(1700, (apart / 1000) * 45 + 100));
        if (!(m <= 50 || backToBack) || !same(a, b) || groups.get(a) === groups.get(b)) continue;
        const merged = groups.get(a).concat(groups.get(b));
        merged.forEach(r => groups.set(r, merged));
      }
    }
    for (const g of new Set(groups.values())) {
      if (g.length < 2) continue;
      const keep = g.slice().sort((a, b) => (+b.cc > 0) - (+a.cc > 0) || b.track - a.track || b.t - a.t || b.id - a.id)[0];
      g.forEach(r => { if (r !== keep) r.dupeOf = keep.id; });
    }
  }

  // Age column: hours up to 96, then days. Colour is UR-MP's: yellow (new) to red (15 days) to magenta (30+).
  function ageOf(t) {
    const hours = Math.max(0, Math.floor((Date.now() - t) / 36e5)), days = Math.floor(hours / 24);
    const clamp = n => Math.max(0, Math.min(255, n));
    return { age: hours <= 96 ? `${hours}h` : `${days}d`, ageBg: `rgb(255, ${clamp(255 - 17 * days)}, ${clamp(17 * (days - 15))})` };
  }

  // What a scanned row shows with the flags it has right now (the same order UR Assist uses on the laptop)
  function scanView(r, cur) {
    const flags = cur ? [...cur.flags] : [];
    const comments = (r.cm || []).map(([role, time]) => ({ role, time }));
    const reps = r.rep ? [{ role: 'reporter', text: r.rep }] : [];
    const text = [r.desc.trim(), r.rep].filter(Boolean).join('\n');
    for (const [flag, is] of Object.entries(AUTO_FLAG)) {
      if (!flags.includes(flag) && !flags.includes(MARK[flag]) && is(text, TYPE_NAMES[r.ty] || '')) flags.push(flag);
    }
    if (r.dupeOf && !flags.includes('dupe') && !flags.includes('iua-nodupe')) flags.push('dupe');
    const has = f => flags.includes(f);
    const last = comments[comments.length - 1];
    const commented = role => comments.some(c => c.role === role);
    const popAuto = !commented('me') && !has('pcoff') && (commented('editor') || has('edrep'));
    const popcorn = popAuto || has('watching');
    const overdue = !!last && last.role !== 'reporter' && Date.now() - last.time >= 72 * 3600e3
      || !comments.length && (has('closure') || has('maybeclosure')) && Date.now() - r.t >= 72 * 3600e3;
    const dupe = has('dupe');
    const rc = Number((flags.find(f => f.startsWith('hid-rc:')) || '').slice(7)) || 0;
    const hidAt = Number((flags.find(f => f.startsWith('hid-at:')) || '').slice(7)) || cur?.updated || 0;
    const newestRep = Math.max(0, ...comments.filter(c => c.role === 'reporter').map(c => c.time));
    const hidden = has('hidden') && (r.rc <= rc || (hidAt > 0 && newestRep > 0 && newestRep <= hidAt + 3000));
    const auto = autoState(r.desc, (commented('me') || commented('editor') ? [{ role: 'editor' }] : reps));
    const circle = (has('seen') || has('waiting')) && !['mapwork', 'missingroad', 'closure', 'maybeclosure', 'asked', 'watching', 'dupe'].some(has);

    const ic = [];
    const add = (...ids) => ids.forEach(id => { if (has(id)) ic.push(id); });
    add('priority');
    if (dupe) add('dupe', 'closure', 'schoolzone', 'trafficlight', 'laneguidance', 'speedlimit', 'missingroad', 'tolltag');
    else if (auto) ic.push(auto.rule.icon);
    else if (overdue && !has('mapwork') && !has('missingroad') && !popcorn) ic.push('xRed');
    else {
      add('mapwork', 'missingroad', 'closure', 'maybeclosure', 'trafficlight', 'schoolzone', 'laneguidance', 'speedlimit', 'tolltag', 'asked');
      if (circle && !popcorn) ic.push('waiting');
      if (popcorn) ic.push('watching');
    }
    if (hidden) ic.push('hidden');

    const note = cur?.note || '';
    const mapTeamOnly = comments.length > 0 && comments.every(c => c.role === 'system');
    const blank = !bodyWithoutCode(r.desc) && mapTeamOnly && !note.trim() && !popcorn && !dupe
      && !['priority', 'mapwork', 'missingroad', 'closure', 'maybeclosure', 'dupe', 'asked', 'watching'].some(has);
    const answered = !!last && last.role === 'reporter';
    const tolltag = has('tolltag') && !popcorn && !dupe;
    const topic = !!auto || ['closure', 'maybeclosure', 'speedlimit', 'trafficlight', 'schoolzone', 'laneguidance'].some(has);
    const seen = circle && !popcorn && !overdue && !dupe && !blank && !tolltag && !topic && !answered;
    return { has, ic, note, k: { hidden, blank, asked: has('asked') && !overdue && !answered, popcorn, dupes: dupe, tolltag, seen } };
  }

  const store = {
    get(k, d) { try { const v = localStorage.getItem('iua-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('iua-' + k, JSON.stringify(v)); } catch { /* storage blocked or full */ } },
  };
  const S = {
    cfg: store.get('cfg', null),
    data: store.get('data', { list: null, flags: {} }),
    hide: store.get('hide', { hidden: true }),
    sort: store.get('sort', null),   // null = UR-MP's order, else { col, dir }
    closed: store.get('closed', {}),   // URs Waze says are closed since the list was made
    tapped: store.get('tapped', {}),   // URs opened from the list, rechecked when you come back
    peek: false, open: 0, busy: '', msg: '', setup: false, draft: null,
  };

  function post(body) {
    const payload = JSON.stringify({ secret: S.cfg.secret, ...body });
    const headers = { 'Content-Type': 'text/plain;charset=utf-8' };
    const parse = (text, status) => {
      try { return JSON.parse(text); } catch { throw new Error(status === 200 ? 'Unexpected reply. Is the web app access set to "Anyone"?' : `HTTP ${status}`); }
    };
    if (typeof GM !== 'undefined' && GM.xmlHttpRequest) {
      return new Promise((resolve, reject) => GM.xmlHttpRequest({
        method: 'POST', url: S.cfg.url, headers, data: payload, timeout: 30000,
        onload: r => { try { resolve(parse(r.responseText, r.status)); } catch (e) { reject(e); } },
        onerror: () => reject(new Error('network error')),
        ontimeout: () => reject(new Error('timed out')),
      }));
    }
    return fetch(S.cfg.url, { method: 'POST', headers, body: payload }).then(async r => parse(await r.text(), r.status));
  }

  async function call(body, label) {
    if (S.busy) return false;
    S.busy = label; S.msg = ''; render();
    let ok = false;
    try {
      const res = await post(body);
      if (res.error) throw new Error(res.error);
      if (!res.phoneOk) throw new Error('The web app is the old version. Redeploy Apps Script with the new Code.gs.');
      const mine = S.data.list?.source === 'phone' ? S.data.list : null;
      if (res.list !== undefined && !(mine && !(res.list?.published > mine.published))) S.data = { list: res.list, flags: res.flags || {} };
      else Object.assign(S.data.flags, res.flags || {});
      if (S.data.list?.source === 'phone' && res.list !== undefined) S.data.flags = await allFlags();
      store.set('data', S.data);
      ok = true;
      if (!S.data.list) S.msg = 'No list saved yet. Tap Scan.';
    } catch (e) {
      S.msg = `${label} failed: ${e.message}`;
    }
    S.busy = ''; render();
    return ok;
  }
  const refresh = async () => { if (await call({ wantPhoneList: true }, 'Loading')) await checkClosed((S.data.list?.rows || []).map(r => r.id)); };

  // The saved list can be older than your last close, so ask Waze about each UR. Closed = not there, or not open.
  let checking = false;
  async function checkClosed(ids) {
    if (checking) return;
    checking = true;
    const want = new Set(ids.map(String));
    const todo = (S.data.list?.rows || []).filter(r => want.has(String(r.id)) && r.lon != null && r.lat != null);
    let next = 0, changed = false;
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (next < todo.length) {
        const r = todo[next++];
        const bbox = [r.lon - 0.001, r.lat - 0.001, r.lon + 0.001, r.lat + 0.001].map(n => (+n).toFixed(6)).join(',');
        try {
          const j = await getJson(`/Descartes/app/Features?language=en&mapUpdateRequestFilter=3%2C0&mapComments=false&bbox=${bbox}`);
          if (!j.mapUpdateRequests) continue;   // an odd answer is not proof it closed
          const u = objects(j.mapUpdateRequests).find(x => String(x.id) === String(r.id));
          const gone = !u || !u.open || !!u.resolvedOn;
          if (gone !== !!S.closed[r.id]) { if (gone) S.closed[r.id] = Date.now(); else delete S.closed[r.id]; changed = true; }
        } catch { /* no answer: leave it on the list */ }
      }
    }));
    checking = false;
    if (changed) { store.set('closed', S.closed); render(); }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkClosed(Object.keys(S.tapped));
  });

  // Every flag and note on the sheet: scanned URs may not be in the laptop's list yet
  async function allFlags() {
    const res = await post({ since: 0, changes: {} });
    if (res.error || !res.changes) throw new Error(res.error || 'no flags came back');
    return res.changes;
  }

  async function scan() {
    if (S.busy) return;
    S.busy = 'Starting scan'; S.msg = ''; render();
    let lock = null;
    try {
      try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed: the screen may sleep */ }
      const flags = await allFlags();   // first, so a wrong secret word shows before the long part
      const list = await scanTexas(text => { S.busy = text; render(); });
      S.data = { list, flags };
      S.closed = {}; store.set('closed', S.closed);
      store.set('data', S.data);
    } catch (e) {
      S.msg = `Scan failed: ${e.message}`;
    } finally { lock?.release().catch(() => {}); }
    S.busy = ''; render();
  }

  // What a row looks like now: the laptop's copy plus any flag changes made since it was published
  function view(r) {
    const cur = S.data.flags[r.id];
    if (r.cm) return scanView(r, cur);
    const has = f => (cur ? cur.flags.includes(f) : r.f.includes(f));
    const added = f => has(f) && !r.f.includes(f);
    const removed = f => r.f.includes(f) && !has(f);
    const ic = r.ic.filter(n => !removed(n === 'waiting' ? 'seen' : n));
    for (const [id] of FLAGS) if (added(id) && !ic.includes(id)) ic.push(id);
    if (r.k.hidden && cur && !has('hidden')) { const i = ic.indexOf('hidden'); if (i >= 0) ic.splice(i, 1); }
    const k = { ...r.k };
    if (cur) {
      if (added('hidden')) k.hidden = true; else if (!has('hidden')) k.hidden = false;
      if (added('asked')) k.asked = true; else if (removed('asked')) k.asked = false;
      if (added('dupe')) k.dupes = true; else if (removed('dupe')) k.dupes = false;
      if (added('tolltag')) k.tolltag = true; else if (removed('tolltag')) k.tolltag = false;
    }
    return { has, ic, k, note: cur ? cur.note : '' };
  }

  function toggleFlag(r, id) {
    const v = view(r);
    const on = v.has(id) && (id !== 'hidden' || v.k.hidden);
    let op;
    if (id === 'hidden') {
      const clear = ['hidden', 'hidoff', 'hid-rc:', 'hid-at:'];
      op = on ? { remove: clear, add: ['hidoff'] } : { remove: clear, add: ['hidden', 'hid-rc:' + (r.rc || 0), 'hid-at:' + Date.now()] };
    } else if (on) {
      // For a scanned UR, remember that the automatic flag was cleared so it does not come straight back
      const marker = r.cm ? (id === 'dupe' ? 'iua-nodupe' : MARK[id]) : null;
      op = { remove: [id], add: marker ? [marker] : [] };
    } else op = { add: [id], remove: id === 'dupe' ? ['iua-nodupe'] : [] };
    call({ phoneOp: { id: r.id, ...op } }, 'Saving');
  }

  function openUrl(r) {
    const path = /\/editor/.test(location.pathname) ? location.pathname.replace(/\/editor.*$/, '/editor') : '/editor';
    const at = r.lon != null && r.lat != null ? `&lat=${r.lat}&lon=${r.lon}&zoomLevel=17` : '';
    return `${location.origin}${path}?env=usa${at}&mapUpdateRequest=${r.id}`;
  }

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid);
    return n;
  };
  const icon = name => { const s = el('span', { class: 'ic' }); s.innerHTML = ICONS[name] || ''; return s; }; // fixed built-in SVGs only
  const btn = (label, onclick, cls = '') => el('button', { type: 'button', class: cls, onclick }, label);

  const CSS = `
  #iua{box-sizing:border-box;position:fixed;inset:0;z-index:2147483000;background:#fff;color:#111;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;font:12px/1.3 -apple-system,Arial,sans-serif;padding:env(safe-area-inset-top) 0 calc(env(safe-area-inset-bottom) + 120px)}
  #iua *{box-sizing:border-box;margin:0;padding:0}
  #iua .wrap{max-width:430px;margin:0 auto;padding:0 4px}
  #iua button{font:inherit;color:#111;background:#f1f3f4;border:1px solid #9aa0a6;border-radius:6px;padding:6px 8px;box-shadow:0 2px 0 #9aa0a6;display:inline-flex;align-items:center;justify-content:center;gap:4px;touch-action:manipulation}
  #iua button:active,#iua .go:active{transform:translateY(2px);box-shadow:inset 0 2px 4px #0006}
  #iua button.on{background:#3c4043;color:#fff;border-color:#202124;box-shadow:inset 0 2px 4px #0009}
  #iua .bar{display:flex;gap:6px;margin:6px 0;align-items:center;flex-wrap:wrap}
  #iua .grow{flex:1}
  #iua .dim{color:#5f6368}
  #iua .msg{background:#fff4e5;border:1px solid #f28c00;border-radius:6px;padding:6px;margin:6px 0}
  #iua .ic{display:inline-block;width:16px;height:16px;flex:none}
  #iua .ic svg{width:100%;height:100%;display:block}
  #iua table{width:100%;border-collapse:collapse;table-layout:fixed}
  #iua th,#iua td{border:1px solid #000;padding:3px 2px;text-align:center;vertical-align:middle;overflow:hidden}
  #iua th{background:#a9d1e8;position:sticky;top:0;font-size:11px}
  #iua th{padding:0}
  #iua button.th{display:flex;flex-direction:column;gap:0;width:100%;min-height:30px;padding:2px 0;border:0;border-radius:0;background:#a9d1e8;box-shadow:inset 0 -3px 0 #6f9fbd;font-weight:700}
  #iua button.th:active{transform:none;box-shadow:inset 0 3px 6px #0007}
  #iua button.th small{font-size:8px;line-height:1}
  #iua td.desc{text-align:left;padding:3px 4px;overflow-wrap:anywhere}
  #iua td.desc div{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  #iua tr.peek td{opacity:.45}
  #iua .st{display:flex;flex-wrap:wrap;gap:1px;justify-content:center;min-height:16px}
  #iua .go{display:flex;justify-content:center;align-items:center;min-height:30px;font-size:20px;color:#111;text-decoration:none}
  #iua td.open{text-align:left;background:#eef6fb;padding:6px}
  #iua td.open .full{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:6px}
  #iua .flags{display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px}
  #iua .flags button{justify-content:flex-start;font-size:11px;padding:6px 4px}
  #iua textarea,#iua input{width:100%;font:16px -apple-system,Arial,sans-serif;border:1px solid #9aa0a6;border-radius:6px;padding:6px;margin:6px 0;background:#fff;color:#111}`;

  const root = el('div', { id: 'iua' });
  const style = el('style');
  style.textContent = CSS;

  function setupView() {
    const url = el('input', { type: 'url', placeholder: 'Apps Script web app URL (ends in /exec)', autocapitalize: 'off' });
    const secret = el('input', { type: 'password', placeholder: 'Secret word', autocapitalize: 'off' });
    url.value = S.cfg?.url || ''; secret.value = S.cfg?.secret || '';
    return [
      el('div', { class: 'bar' }, el('b', {}, 'Setup'), el('span', { class: 'grow' }), el('span', { class: 'dim' }, `v${VERSION}`)),
      el('div', { class: 'dim' }, 'Use the same two things as in the UR Assist tab on your laptop.'),
      url, secret,
      el('div', { class: 'bar' }, btn('Save and load', () => {
        if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url.value.trim()) || !secret.value) { S.msg = 'Enter the /exec web app URL and the secret word.'; render(); return; }
        S.cfg = { url: url.value.trim(), secret: secret.value };
        store.set('cfg', S.cfg);
        S.setup = false;
        refresh();
      }), S.cfg ? btn('Cancel', () => { S.setup = false; render(); }) : null),
    ];
  }

  function expanded(r, v) {
    const note = el('textarea', { rows: '2', placeholder: 'Note' });
    note.value = S.draft ?? v.note;
    note.addEventListener('input', () => { S.draft = note.value; });
    return el('tr', {}, el('td', { class: 'open', colspan: '8' },
      el('div', { class: 'full' }, r.desc || '(no description)'),
      el('div', { class: 'flags' }, FLAGS.map(([id, label]) =>
        btn([icon(id), label], () => toggleFlag(r, id), v.has(id) && (id !== 'hidden' || v.k.hidden) ? 'on' : ''))),
      note,
      el('div', { class: 'bar' }, btn('Save note', async () => {
        if (await call({ phoneOp: { id: r.id, note: note.value } }, 'Saving')) { S.draft = null; render(); }
      }))));
  }

  // Header sorting. A tap sorts, a second tap reverses, a third goes back to UR-MP's order. Blanks stay last.
  const hours = t => { const m = String(t).match(/([\d.]+)\s*(mo|y|w|d|h|m)/i); return m ? +m[1] * { y: 8760, mo: 730, w: 168, d: 24, h: 1, m: 1 / 60 }[m[2].toLowerCase()] : null; };
  const num = t => { const n = parseFloat(String(t).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
  const SORTS = {
    bl: { first: -1, val: x => (x.r.bl ? 1 : 0) },
    age: { first: -1, val: x => hours(x.r.age) },
    type: { first: 1, val: x => x.r.type || null },
    desc: { first: 1, val: x => x.r.desc.trim().toLowerCase() || null },
    cc: { first: -1, val: x => num(x.r.cc) },
    dist: { first: 1, val: x => num(x.r.dist) },
    st: { first: 1, val: x => x.v.ic.join(' ') || null },
  };
  function sortRows(list) {
    const by = S.sort && SORTS[S.sort.col];
    if (!by) return list;
    return list.slice().sort((a, b) => {
      const x = by.val(a), y = by.val(b);
      if (x === null || y === null) return (x === null) - (y === null);
      return (x < y ? -1 : x > y ? 1 : 0) * S.sort.dir;
    });
  }
  function tapSort(col) {
    const { first } = SORTS[col];
    if (S.sort?.col !== col) S.sort = { col, dir: first };
    else S.sort = S.sort.dir === first ? { col, dir: -first } : null;
    store.set('sort', S.sort);
    render();
  }
  function head(col, label) {
    if (!col) return el('th', {}, label);
    const mine = S.sort?.col === col;
    return el('th', {}, el('button', { type: 'button', class: 'th', 'data-sort': col, onclick: () => tapSort(col) },
      label, mine ? el('small', {}, S.sort.dir > 0 ? '▲' : '▼') : null));
  }

  function listView() {
    const list = S.data.list;
    const blacklisted = r => { const f = S.data.flags[r.id]?.flags || []; return f.includes('urmp-bl') && !f.includes('urmp-wl'); };
    const rows = (list?.rows || []).filter(r => !S.closed[r.id] && !(r.cm && blacklisted(r)))
      .map(r => (r.cm ? Object.assign(r, ageOf(r.t)) : r)).map(r => ({ r, v: view(r) }));
    const hiddenBy = x => (S.hide.blank && x.v.k.blank) || CHIPS.some(([key]) => S.hide[key] && x.v.k[key]);
    const shown = sortRows(rows.filter(x => S.peek || !hiddenBy(x) || x.r.id === S.open));
    const nHidden = rows.filter(hiddenBy).length;
    const count = key => rows.filter(x => x.v.k[key]).length;
    const toggle = key => { S.hide[key] = !S.hide[key]; store.set('hide', S.hide); render(); };
    const when = list ? new Date(list.published).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'never';

    const trs = [];
    for (const { r, v } of shown) {
      const toggleOpen = () => { S.open = S.open === r.id ? 0 : r.id; S.draft = null; render(); };
      const age = el('td', {}, r.age);
      if (/^rgb/.test(r.ageBg)) age.style.background = r.ageBg;
      trs.push(el('tr', { class: S.peek && hiddenBy({ r, v }) ? 'peek' : '', 'data-ur': r.id },
        el('td', {}, r.bl ? icon('blacklist') : ''),
        age,
        el('td', {}, r.type),
        el('td', { class: 'desc', onclick: toggleOpen }, el('div', {}, r.desc)),
        el('td', {}, r.cc),
        el('td', {}, String(r.dist || '').replace(/\s*(mi|km)\b.*$/i, '')),
        el('td', {}, el('a', { class: 'go', href: openUrl(r), target: '_blank', rel: 'noopener', onclick: () => { S.tapped[r.id] = Date.now(); store.set('tapped', S.tapped); } }, '◎')),
        el('td', { onclick: toggleOpen }, el('div', { class: 'st' }, v.ic.map(icon), v.note ? icon('noteOn') : null))));
      if (S.open === r.id) trs.push(expanded(r, v));
    }
    const widths = [20, 30, 34, 0, 20, 30, 30, 34];
    return [
      el('div', { class: 'bar' },
        el('b', {}, 'iPhone UR Assist'), el('span', { class: 'dim' }, `v${VERSION}`), el('span', { class: 'grow' }),
        btn('Scan', scan), btn('Refresh', refresh), btn('Setup', () => { S.setup = true; render(); })),
      el('div', { class: 'dim' }, `${list?.source === 'phone' ? 'Scanned on this phone' : 'List from laptop'}: ${when}`),
      el('div', { class: 'bar' },
        btn(`No-Desc / Map Team ${S.hide.blank ? 'hidden' : 'hide'} (${count('blank')})`, () => toggle('blank'), 'grow' + (S.hide.blank ? ' on' : '')),
        btn(S.peek ? 'Peeking' : 'Peek', () => { S.peek = !S.peek; render(); }, S.peek ? 'on' : '')),
      el('div', { class: 'bar' }, el('span', {}, `${shown.length}/${rows.length} · Hide:`),
        CHIPS.map(([key, ic]) => btn([icon(ic), String(count(key))], () => toggle(key), S.hide[key] ? 'on' : ''))),
      el('div', {}, `${rows.length} URs (${nHidden} hidden)`),
      el('table', {},
        el('colgroup', {}, widths.map(w => { const c = el('col'); if (w) c.style.width = w + 'px'; return c; })),
        el('thead', {}, el('tr', {}, [['bl', ''], ['age', 'Age'], ['type', 'Ty'], ['desc', 'Description'], ['cc', '#'], ['dist', 'Mi'], [null, '◎']].map(([c, h]) => head(c, h)), head('st', icon('mapwork')))),
        el('tbody', {}, trs)),
    ];
  }

  function render() {
    const top = root.scrollTop;
    root.replaceChildren(el('div', { class: 'wrap' },
      S.busy ? el('div', { class: 'msg' }, `${S.busy}...`) : null,
      S.msg ? el('div', { class: 'msg' }, S.msg) : null,
      !S.cfg || S.setup ? setupView() : listView()));
    root.scrollTop = top;
  }

  // Keep WME's keyboard shortcuts from reacting to typing in the note or setup boxes
  for (const t of ['keydown', 'keyup', 'keypress']) root.addEventListener(t, e => e.stopPropagation());
  document.head.append(style);
  document.body.append(root);

  // WME sets its own page width, which shrinks the list and can push its bottom behind Safari's bars.
  // Use the phone's real width, and keep the list exactly the size of what is visible.
  function fixViewport() {
    const want = 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover';
    const metas = [...document.querySelectorAll('meta[name="viewport"]')];
    if (metas.length === 1 && metas[0].content === want) return;
    metas.forEach(m => m.remove());
    document.head.append(el('meta', { name: 'viewport', content: want }));
  }
  function fit() {
    const vv = window.visualViewport;
    if (!vv) return;
    Object.assign(root.style, { top: vv.offsetTop + 'px', left: vv.offsetLeft + 'px', width: vv.width + 'px', height: vv.height + 'px', right: 'auto', bottom: 'auto' });
  }
  fixViewport(); fit();
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', fit);
  for (const ms of [1000, 4000, 10000]) setTimeout(() => { fixViewport(); fit(); }, ms);
  render();
  if (S.cfg) refresh();
})();
