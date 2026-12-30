export const icons = [
  <svg viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v3M12 19v3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M2 12h3M19 12h3M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12" />
  </svg>,
  <svg viewBox="0 0 24 24">
    <path d="M4 5v14M9 5v14M14 5v14M19 5l2 14" />
  </svg>,
  <svg viewBox="0 0 24 24">
    <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6zM9 3v15M15 6v15" />
  </svg>,
  <svg viewBox="0 0 24 24">
    <rect x="3" y="4" width="18" height="17" />
    <path d="M3 10h18M8 2v4M16 2v4" />
  </svg>,
  <svg viewBox="0 0 24 24">
    <path d="M4 19h5v-5h5V9h6V5" />
  </svg>,
];
export const park = (
  <>
    <rect width="390" height="340" fill="#0F131A" />

    <path d="M-10,90 Q95,40 190,72 T395,58" fill="none" stroke="#18202C" strokeWidth="1" />
    <path d="M-10,140 Q120,95 215,120 T400,115" fill="none" stroke="#18202C" strokeWidth="1" />
    <path d="M-10,210 Q140,175 245,205 T400,190" fill="none" stroke="#18202C" strokeWidth="1" />

    <polygon
      points="75,155 190,140 245,195 165,255 82,235"
      fill="#131D1A"
      stroke="#1D2B26"
      strokeWidth="1"
    />
    <path d="M20,310 C110,270 215,295 375,235" fill="none" stroke="#17283D" strokeWidth="6" />

    <g stroke="#1E2532" strokeWidth="1.2">
      <line x1="60" y1="0" x2="60" y2="340" />
      <line x1="145" y1="0" x2="145" y2="340" />
      <line x1="240" y1="0" x2="240" y2="340" />
      <line x1="325" y1="0" x2="325" y2="340" />
      <line x1="0" y1="110" x2="390" y2="110" />
      <line x1="0" y1="195" x2="390" y2="195" />
      <line x1="0" y1="265" x2="390" y2="265" />
    </g>
    <text
      x="115"
      y="200"
      fill="#2E3B4E"
      fontSize="9"
      fontFamily="Inter"
      fontWeight="600"
      letterSpacing="0.12em"
    >
      SHENANDOAH PARK
    </text>
    <text x="248" y="102" fill="#2E3B4E" fontSize="8" fontFamily="Inter" letterSpacing="0.1em">
      HARRISONBURG
    </text>
  </>
);
export const ROUTE_LOOPS = {
  5: [
    {
      name: 'Purcell Park Flat 5.1k',
      distKm: 5.1,
      gainM: 42,
      gapIdx: 1.02,
      pts: [
        [72, 225],
        [118, 175],
        [188, 162],
        [252, 185],
        [242, 235],
        [162, 252],
        [95, 244],
        [72, 225],
      ],
      elev: [392, 398, 408, 414, 406, 396, 393, 392],
    },
    {
      name: 'Hillandale Ridge 5.3k',
      distKm: 5.3,
      gainM: 88,
      gapIdx: 1.06,
      pts: [
        [72, 225],
        [105, 152],
        [170, 122],
        [236, 148],
        [228, 215],
        [150, 242],
        [72, 225],
      ],
      elev: [392, 418, 448, 432, 410, 398, 392],
    },
    {
      name: 'Blacks Run Greenway 4.9k',
      distKm: 4.9,
      gainM: 28,
      gapIdx: 1.01,
      pts: [
        [72, 225],
        [132, 212],
        [210, 204],
        [278, 220],
        [238, 262],
        [148, 260],
        [72, 225],
      ],
      elev: [392, 396, 404, 402, 397, 394, 392],
    },
  ],
  8: [
    {
      name: 'Shenandoah Park 8.4k',
      distKm: 8.4,
      gainM: 124,
      gapIdx: 1.05,
      pts: [
        [68, 238],
        [108, 174],
        [165, 126],
        [244, 114],
        [312, 158],
        [292, 232],
        [212, 262],
        [122, 258],
        [68, 238],
      ],
      elev: [395, 412, 442, 468, 452, 420, 404, 398, 395],
    },
    {
      name: 'Arboretum Climbs 8.1k',
      distKm: 8.1,
      gainM: 178,
      gapIdx: 1.09,
      pts: [
        [68, 238],
        [94, 158],
        [156, 92],
        [232, 86],
        [296, 134],
        [264, 218],
        [172, 256],
        [68, 238],
      ],
      elev: [395, 428, 476, 492, 456, 418, 402, 395],
    },
    {
      name: 'Valley Tempo Loop 8.6k',
      distKm: 8.6,
      gainM: 64,
      gapIdx: 1.02,
      pts: [
        [68, 238],
        [136, 196],
        [224, 182],
        [318, 198],
        [328, 254],
        [228, 274],
        [130, 264],
        [68, 238],
      ],
      elev: [395, 404, 418, 424, 412, 402, 397, 395],
    },
  ],
  12: [
    {
      name: 'Massanutten Foothills 12.2k',
      distKm: 12.2,
      gainM: 210,
      gapIdx: 1.07,
      pts: [
        [56, 245],
        [88, 162],
        [148, 88],
        [242, 74],
        [328, 118],
        [336, 214],
        [262, 272],
        [152, 278],
        [56, 245],
      ],
      elev: [395, 432, 482, 512, 474, 428, 406, 399, 395],
    },
    {
      name: 'North River Rollers 11.8k',
      distKm: 11.8,
      gainM: 145,
      gapIdx: 1.04,
      pts: [
        [56, 245],
        [118, 186],
        [194, 124],
        [286, 112],
        [344, 174],
        [308, 248],
        [204, 274],
        [110, 268],
        [56, 245],
      ],
      elev: [395, 418, 448, 462, 438, 414, 402, 398, 395],
    },
    {
      name: 'Eastside Threshold 12.4k',
      distKm: 12.4,
      gainM: 92,
      gapIdx: 1.03,
      pts: [
        [56, 245],
        [142, 208],
        [248, 168],
        [346, 184],
        [332, 262],
        [226, 282],
        [122, 272],
        [56, 245],
      ],
      elev: [395, 408, 426, 434, 416, 404, 398, 395],
    },
  ],
  18: [
    {
      name: 'Shenandoah Long 18.2k',
      distKm: 18.2,
      gainM: 312,
      gapIdx: 1.08,
      pts: [
        [48, 252],
        [78, 154],
        [138, 72],
        [248, 62],
        [342, 102],
        [348, 218],
        [278, 282],
        [158, 286],
        [48, 252],
      ],
      elev: [395, 442, 512, 548, 494, 436, 410, 400, 395],
    },
    {
      name: 'Blue Ridge Out-Back 17.8k',
      distKm: 17.8,
      gainM: 248,
      gapIdx: 1.06,
      pts: [
        [48, 252],
        [112, 188],
        [198, 118],
        [298, 84],
        [352, 148],
        [312, 246],
        [202, 282],
        [102, 276],
        [48, 252],
      ],
      elev: [395, 428, 476, 506, 464, 424, 406, 399, 395],
    },
    {
      name: 'Flat Marathon Prep 18.4k',
      distKm: 18.4,
      gainM: 122,
      gapIdx: 1.02,
      pts: [
        [48, 252],
        [138, 212],
        [244, 174],
        [348, 188],
        [338, 266],
        [230, 286],
        [124, 278],
        [48, 252],
      ],
      elev: [395, 412, 434, 442, 422, 408, 400, 395],
    },
  ],
};
