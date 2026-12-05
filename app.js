/* Good Measure: a to-scale yard layout tool. 1 ft = 24 board units. */
(() => {
  'use strict';

  // Two spaces share this app: the garden (the default) and the home (?space=home).
  // Each space has its own pieces, plans, and templates.
  const SPACE = new URLSearchParams(location.search).get('space') === 'home' ? 'home' : 'garden';
  document.documentElement.dataset.space = SPACE;
  document.querySelector(`.space-switch a[data-space="${SPACE}"]`)?.setAttribute('aria-current', 'page');
  const PX = 24;            // board units per foot
  const SNAP = SPACE === 'home' ? 0.25 : 0.5; // snap step in feet: 3 in indoors, 6 in outdoors
  const M = { l: 34, t: 24, r: 14, b: 34 }; // ruler margins in board units
  // The garden keeps its old keys, so that saved plans still load.
  const STORE_KEY = SPACE === 'home' ? 'good-measure-home-v1' : 'garden-planner-v1';
  const NS = 'http://www.w3.org/2000/svg';
  const BIG_TREES = new Set(['tree']);
  const PEOPLE_UNDERLAYS = new Set(['lounging-blanket', 'sunbathing-towel']);

  // Default outlines for curved shapes, in feet around (0, 0).
  const BED_POINTS = [[-5, 0], [-2.5, -3], [2.5, -2.5], [5, 0], [2.5, 2.5], [0, 1], [-2.5, 3]];
  const PATH_POINTS = [[-8, 2], [-3, 2], [3, -2], [8, -2]];
  const LAWN_POINTS = [[-7.5, -1], [-4, -3.5], [2, -4.5], [7, -2], [7, 2.5], [1, 4], [-4, 4.5]];
  // A 6 x 4 ft pond, the same outline as the old pond art.
  const POND_POINTS = [[-2.6, 0], [-1.9, -1.7], [0.4, -2], [2.8, -0.9], [2.6, 1.1], [0.6, 2], [-1.8, 1.6]];
  // Curved shapes with a closed outline. The others are open paths.
  const CLOSED = new Set(['curved-bed', 'lawn', 'water-feature']);
  // Walls start as a closed 12 x 10 ft room. The last point sits on the first, and square line caps close the corner.
  const WALL_POINTS = [[-6, -5], [6, -5], [6, 5], [-6, 5], [-6, -5]];
  const SHAPE_POINTS = { 'curved-bed': BED_POINTS, 'curved-path': PATH_POINTS, lawn: LAWN_POINTS, 'water-feature': POND_POINTS, wall: WALL_POINTS, 'wall-run': [[-4, 0], [4, 0]] };
  // Point-based shapes made of straight runs with square corners.
  const SQUARE = new Set(['wall', 'wall-run']);
  // A room (closed walls) and a single wall share the wall art and settings. Add points to a single wall for a bay.
  const WALLS = SQUARE;
  const SURFACES = { gravel: 'Gravel', pavers: 'Pavers', stones: 'Stepping stones', bark: 'Bark mulch' };

  // A piece with fixed-size styles. Each style: [key, name, art file, w, h]. The first style is the default.
  function styled(id, name, list) {
    const styles = {};
    for (const [k, n, art, w, h] of list) styles[k] = [n, art, w, h];
    return { id, name, w: list[0][3], h: list[0][4], kind: 'image', styles };
  }

  // A generated piece that comes in fixed sizes. Each size: [key, name, width in inches, depth in inches].
  function sized(id, name, layer, list) {
    const styles = {};
    for (const [k, n, w, h] of list) styles[k] = [n, null, w / 12, h / 12];
    // Number keys such as '48' sort first in an object, so the default size is kept apart.
    return { id, name, w: list[0][2] / 12, h: list[0][3] / 12, layer, kind: 'custom', styles, styleLabel: 'Size', firstStyle: list[0][0] };
  }

  // Piece catalog. Footprints come from the Figma component library (w, h in feet).
  // kind: 'image' (Figma art), 'custom' (generated rectangle art), 'shape' (curved, point-based).
  const CATEGORIES = [
    {
      index: '', name: 'Structures & paths',
      pieces: [
        { id: 'patio', name: 'Patio & deck', w: 12, h: 10, resize: 'both', layer: 0, kind: 'custom',
          surfaces: { pavers: 'Pavers', wood: 'Wood deck', concrete: 'Concrete', gravel: 'Gravel' } },
        { id: 'curved-path', name: 'Path', w: 16, h: 7, layer: 0, kind: 'shape' },
        { id: 'fence', name: 'Fence', w: 8, h: 0.5, resize: 'length', layer: 2, kind: 'custom' },
        { id: 'building', name: 'Building', w: 12, h: 10, resize: 'both', layer: 1, kind: 'custom',
          roofs: { peaked: 'Peaked', flat: 'Flat' } },
        { id: 'greenhouse', name: 'Greenhouse', w: 7.5, h: 6, resize: 'both', layer: 1, kind: 'custom' },
        { id: 'pergola', name: 'Pergola', w: 12, h: 10, resize: 'both', layer: 3, kind: 'image' },
        { id: 'trellis', name: 'Trellis', w: 8, h: 0.5, resize: 'length', layer: 2, kind: 'custom' },
        { id: 'gate', name: 'Gate', w: 5, h: 0.5, resize: 'length', layer: 2, kind: 'custom' },
      ],
    },
    {
      index: 'A', name: 'Plants & beds',
      pieces: [
        { id: 'tree', name: 'Tree', w: 10, h: 10, resize: 'uniform', kind: 'image', art: 'shade-tree' },
        { id: 'bush', name: 'Bush', w: 4, h: 4, resize: 'uniform', kind: 'image',
          styles: { leafy: ['Leafy bush', 'leafy-bush'], flowering: ['Flowering bush', 'flowering-bush'] } },
        { id: 'house-plant', name: 'Plant', w: 2, h: 2, resize: 'uniform', kind: 'custom' },
        { id: 'hedge', name: 'Hedge', w: 6, h: 2, resize: 'both', layer: 1, kind: 'custom' },
        { id: 'bed', name: 'Garden bed', w: 6, h: 3, resize: 'both', kind: 'bed', fills: true, raisable: true },
        { id: 'curved-bed', name: 'Curved bed', w: 10, h: 6, layer: 1, kind: 'shape', fills: true },
        { id: 'lawn', name: 'Lawn', w: 16, h: 11, layer: 0, kind: 'shape' },
        { id: 'planter', name: 'Planter', w: 2.5, h: 2.5, resize: 'both', kind: 'planter',
          fills: ['flowers', 'greenery'], shapes: { round: 'Round', square: 'Square' } },
      ],
    },
    {
      index: 'B', name: 'Outdoor living',
      pieces: [
        styled('sofa', 'Sofa', [['sofa', 'Sofa', 'modular-sofa', 8, 3], ['corner', 'Corner sofa', 'modular-corner', 8, 6], ['single', 'Single seat', 'modular-single-seat', 3, 3]]),
        ['lounge-chair', 'Lounge chair', 3, 3],
        ['sunlounger', 'Chaise lounge', 6.5, 2.5], ['hammock', 'Hammock', 10, 4],
        { id: 'bench', name: 'Bench', w: 5, h: 2, resize: 'length', kind: 'custom' },
        styled('dining-set', 'Dining set', [['six-seat', 'Six-seat dining set', 'six-seat-dining-set', 9, 6], ['picnic', 'Picnic dining set', 'picnic-dining-set', 7, 5]]),
        { id: 'round-table', name: 'Round table', w: 3.5, h: 3.5, resize: 'uniform', kind: 'custom' },
        { id: 'rect-table', name: 'Rectangular table', w: 4.5, h: 2.5, resize: 'both', kind: 'custom' },
        ['parasol', 'Parasol', 9, 9],
        styled('bbq', 'Grill', [['gas', 'Gas grill', 'gas-bbq', 5, 2.5], ['kettle', 'Kettle grill', 'kettle-bbq', 2.5, 2.5]]),
        styled('fire-pit', 'Fire pit', [['round', 'Round fire pit', 'round-fire-pit', 4, 4], ['square', 'Square fire pit', 'square-fire-pit', 4, 4]]),
        ['jacuzzi', 'Hot tub', 7.5, 7.5],
        ['lounging-blanket', 'Picnic blanket', 7, 5], ['sunbathing-towel', 'Beach towel', 6.5, 3],
        { id: 'water-feature', name: 'Water feature', w: 6, h: 4, layer: 1, kind: 'shape' },
        { id: 'rock', name: 'Rock', w: 2, h: 1.5, resize: 'both', kind: 'custom' },
      ],
    },
    {
      index: 'C', name: 'Play',
      pieces: [
        ['trampoline', 'Trampoline', 10, 10], ['swing-set', 'Swing set', 8, 6],
        ['slide', 'Slide', 7, 3], ['sandbox', 'Sandbox', 5, 5],
      ],
    },
    {
      index: 'D', name: 'Cars, bikes & utilities',
      pieces: [
        styled('car', 'Car', [['compact', 'Compact car', 'compact-car', 15.5, 6], ['suv', 'SUV', 'suv', 17.5, 7]]),
        styled('bike', 'Bike', [['bicycle', 'Bicycle', 'bicycle', 6, 2], ['cargo', 'Cargo bicycle', 'cargo-bicycle', 7.5, 2.5],
          ['scooter', 'Scooter', 'scooter', 6, 2.5], ['motorbike', 'Motorbike', 'motorbike', 7.5, 3]]),
        styled('bin', 'Bin', [['compost', 'Compost bin', 'compost-bin', 3, 3], ['wheelie', 'Trash can', 'wheelie-bin', 2, 2.5]]),
        ['wheelbarrow', 'Wheelbarrow', 5, 2.5],
        ['rain-barrel', 'Rain barrel', 2, 2.25], ['hose-reel', 'Hose reel', 2.5, 2], ['ac-unit', 'AC unit', 3, 3],
      ],
    },
    {
      index: 'F', name: 'Pets & wildlife',
      pieces: [
        ['chicken-coop', 'Chicken coop', 6, 4], ['dog-house', 'Dog house', 4, 3],
        { id: 'dog', name: 'Dog', w: 3, h: 1.5, layer: 4, kind: 'image' }, { id: 'cat', name: 'Cat', w: 2, h: 1, layer: 4, kind: 'image' },
        ['beehive', 'Beehive', 2, 2], ['bird-bath', 'Bird bath', 2.5, 2.5],
      ],
    },
    {
      index: 'E', name: 'People',
      pieces: [
        ['standing-adult', 'Standing', 2, 1.75], ['walking-adult', 'Walking', 2, 3.25],
        ['seated-upright', 'Sitting', 2, 2.75], ['sitting-cross-legged', 'Cross-legged', 2.75, 2.75],
        ['kneeling-gardener', 'Gardening', 2.25, 3], ['sunbathing', 'Sunbathing', 6, 2.75],
        ['reclining-in-hammock', 'Lounging', 5.5, 2.5], ['walking-child', 'Child walking', 1.5, 2.5],
        // Retired from the library. Kept so that older plans still draw them.
        { id: 'lounging', name: 'Lounging on blanket', w: 6, h: 2, kind: 'image', hidden: true },
        { id: 'floating', name: 'Floating', w: 6, h: 3.5, kind: 'image', hidden: true },
      ],
    },
  ];

  // Home catalog. It starts with furniture that the garden art already covers.
  const HOME_CATEGORIES = [
    {
      index: '', name: 'Structure',
      pieces: [
        { id: 'wall', name: 'Room', w: 12, h: 10, layer: 2, kind: 'shape' },
        { id: 'wall-run', name: 'Wall', w: 8, h: 0.5, layer: 2, kind: 'shape' },
        { id: 'door', name: 'Door', w: 2.5, h: 3, resize: 'length', sizeLabel: 'Width', layer: 3, kind: 'custom', tieH: w => w + 0.5 },
        { id: 'window', name: 'Window', w: 3, h: 0.5, resize: 'length', sizeLabel: 'Width', layer: 3, kind: 'custom' },
        { id: 'opening', name: 'Opening', w: 3, h: 0.5, resize: 'length', sizeLabel: 'Width', layer: 3, kind: 'custom' },
        { id: 'stairs', name: 'Stairs', w: 3, h: 10, resize: 'both', layer: 1, kind: 'custom', unit: 'ft' },
        { id: 'balcony', name: 'Balcony', w: 10, h: 5, resize: 'both', layer: 0, kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Living',
      pieces: [
        sized('sofa', 'Sofa', 1, [['sofa', '3 seats, 84″', 84, 36], ['loveseat', 'Loveseat, 70″', 70, 36], ['large', '3 seats, 94″', 94, 36],
          ['corner', 'Sectional with chaise, 105″', 105, 70], ['single', 'Single seat, 35″', 35, 36]]),
        { id: 'lounge-chair', name: 'Armchair', w: 34 / 12, h: 34 / 12, kind: 'custom' },
        // The depth includes the footrest, out, so that the plan keeps room for it.
        { id: 'recliner', name: 'Recliner', w: 3, h: 5, kind: 'custom' },
        { id: 'chaise', name: 'Chaise lounge', w: 66 / 12, h: 30 / 12, resize: 'both', kind: 'custom' },
        { id: 'ottoman', name: 'Ottoman', w: 2, h: 2, resize: 'both', kind: 'custom' },
        { id: 'rect-table', name: 'Coffee table', w: 4, h: 2, resize: 'both', kind: 'custom', shapes: { rect: 'Rectangle', round: 'Round', oval: 'Oval' } },
        { id: 'round-table', name: 'Side table', w: 2, h: 2, resize: 'uniform', kind: 'custom' },
        { id: 'rug', name: 'Rug', w: 8, h: 5, resize: 'both', layer: 0, kind: 'custom', shapes: { rect: 'Rectangle', round: 'Round', oval: 'Oval' } },
        { id: 'hearth-rug', name: 'Hearth rug', w: 5, h: 2.5, resize: 'both', layer: 0, kind: 'custom' },
        { id: 'sheepskin', name: 'Sheepskin rug', w: 3, h: 2, resize: 'both', layer: 0, kind: 'custom' },
        sized('fireplace', 'Fireplace', 1, [['48', '48″ wide', 48, 24], ['36', '36″ wide', 36, 24]]),
        { id: 'tv-console', name: 'TV console', w: 5, h: 1.5, resize: 'both', kind: 'custom' },
        // A TV on the wall. The size is the screen diagonal. The width is the real width of the set.
        sized('tv', 'TV', 3, [['55', '55″ screen, 48″ wide', 48, 4], ['43', '43″ screen, 38″ wide', 38, 4], ['65', '65″ screen, 57″ wide', 57, 4],
          ['75', '75″ screen, 66″ wide', 66, 4], ['85', '85″ screen, 75″ wide', 75, 4]]),
        { id: 'media-shelf', name: 'Floating media shelf', w: 5, h: 1, resize: 'both', layer: 2, kind: 'custom' },
        { id: 'bookshelf', name: 'Bookshelf', w: 3, h: 1, resize: 'both', kind: 'custom' },
        { id: 'shelves', name: 'Shelves', w: 3, h: 10 / 12, resize: 'both', kind: 'custom' },
        { id: 'console-table', name: 'Console table', w: 4, h: 15 / 12, resize: 'both', kind: 'custom' },
        { id: 'window-seat', name: 'Window seat', w: 5, h: 21 / 12, resize: 'both', kind: 'custom' },
        { id: 'floor-lamp', name: 'Floor lamp', w: 1.5, h: 1.5, resize: 'uniform', kind: 'custom' },
        { id: 'house-plant', name: 'Plant', w: 1.5, h: 1.5, resize: 'uniform', kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Music',
      pieces: [
        sized('piano', 'Piano', 1, [['grand', 'Grand, 58″ × 60″', 58, 76], ['baby', 'Baby grand, 56″ × 54″', 56, 70], ['upright', 'Upright, 58″ × 24″', 58, 40]]),
        { id: 'keyboard', name: 'Keyboard on a stand', w: 54 / 12, h: 14 / 12, kind: 'custom' },
        { id: 'guitar', name: 'Guitar on a stand', w: 1.5, h: 2, kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Dining',
      pieces: [
        sized('dining-set', 'Dining set', 1, [['six-seat', '6 seats, 72″ table', 72, 64], ['four-seat', '4 seats, 48″ table', 48, 64],
          ['eight-seat', '8 seats, 96″ table', 120, 64], ['round-four', '4 seats, 36″ round', 64, 64], ['round-six', '6 seats, 48″ round', 76, 76],
          ['oval-six', '6 seats, 72″ oval', 72, 64], ['oval-eight', '8 seats, 96″ oval', 120, 64], ['bistro', '2 seats, 32″ square', 56, 32]]),
        { id: 'bench', name: 'Bench', w: 4, h: 1.5, resize: 'length', kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Bedroom',
      pieces: [
        sized('bed', 'Bed', 1, [['queen', 'Queen, 60″ × 80″', 60, 80], ['twin', 'Twin, 38″ × 75″', 38, 75], ['twin-xl', 'Twin XL, 38″ × 80″', 38, 80],
          ['full', 'Full, 54″ × 75″', 54, 75], ['king', 'King, 76″ × 80″', 76, 80], ['cal-king', 'California king, 72″ × 84″', 72, 84]]),
        { id: 'nightstand', name: 'Nightstand', w: 22 / 12, h: 16 / 12, resize: 'both', kind: 'custom' },
        { id: 'dresser', name: 'Dresser', w: 5, h: 20 / 12, resize: 'both', kind: 'custom' },
        { id: 'closet', name: 'Closet', w: 4, h: 2, resize: 'both', kind: 'custom' },
        { id: 'walk-in', name: 'Walk-in closet', w: 6, h: 6, resize: 'both', kind: 'custom' },
        { id: 'wardrobe', name: 'Wardrobe', w: 4, h: 2, resize: 'both', kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Office & kids',
      pieces: [
        { id: 'desk', name: 'Desk', w: 4, h: 3, resize: 'both', kind: 'custom' },
        { id: 'office-chair', name: 'Office chair', w: 26 / 12, h: 26 / 12, kind: 'custom' },
        sized('crib', 'Crib', 1, [['standard', 'Standard, 54″ × 30″', 54, 30], ['mini', 'Mini, 40″ × 26″', 40, 26]]),
        { id: 'changing-table', name: 'Changing table', w: 3, h: 20 / 12, resize: 'both', kind: 'custom' },
        { id: 'bunk-bed', name: 'Bunk bed', w: 42 / 12, h: 80 / 12, kind: 'custom' },
        { id: 'toy-chest', name: 'Toy chest', w: 3, h: 1.5, resize: 'both', kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Bath & laundry',
      pieces: [
        { id: 'toilet', name: 'Toilet', w: 20 / 12, h: 30 / 12, kind: 'custom' },
        { id: 'vanity', name: 'Vanity', w: 3, h: 21 / 12, resize: 'both', kind: 'custom' },
        sized('tub', 'Tub', 1, [['60', 'Alcove, 60″ × 30″', 60, 30], ['66', 'Soaking, 66″ × 32″', 66, 32], ['free', 'Freestanding, 67″ × 32″', 67, 32]]),
        { id: 'shower', name: 'Shower', w: 3, h: 3, resize: 'both', kind: 'custom' },
        { id: 'bath-mat', name: 'Bath mat', w: 34 / 12, h: 21 / 12, resize: 'both', layer: 0, kind: 'custom', shapes: { rect: 'Rectangle', round: 'Round', oval: 'Oval' } },
        { id: 'linen-cabinet', name: 'Linen cabinet', w: 2, h: 16 / 12, resize: 'both', kind: 'custom' },
        { id: 'towel-bar', name: 'Towel bar', w: 2, h: 4 / 12, resize: 'length', sizeLabel: 'Width', layer: 3, kind: 'custom' },
        sized('laundry', 'Washer & dryer', 1, [['pair', 'Side by side, 54″', 54, 30], ['stacked', 'Stacked, 27″', 27, 30]]),
      ],
    },
    {
      index: '', name: 'Entry & utility',
      pieces: [
        { id: 'shoe-bench', name: 'Shoe bench', w: 3, h: 14 / 12, resize: 'both', kind: 'custom' },
        { id: 'coat-rack', name: 'Coat rack', w: 2, h: 2, resize: 'uniform', kind: 'custom' },
        { id: 'water-heater', name: 'Water heater', w: 2, h: 2, resize: 'uniform', kind: 'custom' },
        { id: 'furnace', name: 'Furnace', w: 22 / 12, h: 28 / 12, resize: 'both', kind: 'custom' },
        // The panel on the wall, and the clear space that the electrical code asks for in front of it: 30 in wide and 36 in deep.
        { id: 'electrical-panel', name: 'Electrical panel', w: 30 / 12, h: 40 / 12, kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Kitchen',
      pieces: [
        { id: 'counter', name: 'Counter', w: 6, h: 25 / 12, resize: 'both', kind: 'custom' },
        { id: 'island', name: 'Island', w: 6, h: 4, resize: 'both', kind: 'custom' },
        { id: 'peninsula', name: 'Peninsula', w: 6, h: 4, resize: 'both', kind: 'custom' },
        { id: 'butcher-block', name: 'Butcher block', w: 4, h: 2, resize: 'both', kind: 'custom' },
        { id: 'upper-cabinets', name: 'Upper cabinets', w: 6, h: 1, resize: 'both', layer: 3, kind: 'custom' },
        { id: 'pantry', name: 'Pantry cabinet', w: 30 / 12, h: 2, resize: 'both', kind: 'custom' },
        { id: 'bar-stool', name: 'Bar stool', w: 16 / 12, h: 16 / 12, kind: 'custom' },
        sized('sink', 'Sink', 2, [['single', 'Single bowl, 30″', 30, 22], ['double', 'Double bowl, 33″', 33, 22]]),
        sized('range', 'Range', 2, [['30', '30″, 4 burners', 30, 26], ['36', '36″, 6 burners', 36, 26]]),
        { ...sized('fridge', 'Fridge', 1, [['30', '30″', 30, 30], ['33', '33″', 33, 30], ['36', '36″ French door', 36, 30]]), shallow: 25 },
        sized('dishwasher', 'Dishwasher', 2, [['24', '24″', 24, 24], ['18', '18″ compact', 18, 24]]),
        { id: 'wall-oven', name: 'Wall oven', w: 30 / 12, h: 25 / 12, kind: 'custom' },
        { id: 'microwave', name: 'Microwave over range', w: 30 / 12, h: 16 / 12, layer: 3, kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Fitness',
      pieces: [
        { id: 'treadmill', name: 'Treadmill', w: 3, h: 80 / 12, kind: 'custom' },
        { id: 'exercise-bike', name: 'Exercise bike', w: 22 / 12, h: 50 / 12, kind: 'custom' },
        { id: 'yoga-mat', name: 'Yoga mat', w: 2, h: 68 / 12, resize: 'both', layer: 0, kind: 'custom' },
      ],
    },
    {
      index: '', name: 'Pets',
      pieces: [
        sized('dog-bed', 'Dog bed', 1, [['medium', 'Medium, 36″ × 28″', 36, 28], ['small', 'Small, 24″ × 18″', 24, 18], ['large', 'Large, 44″ × 32″', 44, 32]]),
        { id: 'cat-bed', name: 'Cat bed', w: 1.5, h: 1.5, resize: 'uniform', kind: 'custom' },
        { id: 'litter-box', name: 'Litter box', w: 20 / 12, h: 16 / 12, kind: 'custom' },
        { id: 'dog', name: 'Dog', w: 3, h: 1.5, layer: 4, kind: 'image' }, { id: 'cat', name: 'Cat', w: 2, h: 1, layer: 4, kind: 'image' },
      ],
    },
    {
      index: '', name: 'People',
      pieces: [
        ['standing-adult', 'Standing', 2, 1.75], ['walking-adult', 'Walking', 2, 3.25], ['seated-upright', 'Sitting', 2, 2.75],
        ['sitting-cross-legged', 'Cross-legged', 2.75, 2.75], ['sunbathing', 'Lying down', 6, 2.75], ['reclining-in-hammock', 'Stretching out', 5.5, 2.5],
        ['walking-child', 'Child', 1.5, 2.5], ['cellist', 'Cellist', 2.5, 3.5], ['drummer', 'Drummer with drums', 5, 4.5],
      ].map(([id, name, w, h]) => ({ id, name, w, h, layer: 4, kind: 'image' })),
    },
  ];
  const CATALOG = SPACE === 'home' ? HOME_CATEGORIES : CATEGORIES;

  // Normalize tuples into piece definitions and build a lookup.
  // Stacking groups: ground surfaces < plantings and objects < fences < parasol < people < large trees.
  const DEFS = {};
  for (const cat of CATALOG) {
    cat.pieces = cat.pieces.map(p => {
      const def = Array.isArray(p) ? { id: p[0], name: p[1], w: p[2], h: p[3], kind: 'image' } : p;
      if (def.layer === undefined) {
        if (BIG_TREES.has(def.id)) def.layer = 5;
        else if (cat.index === 'E' && !PEOPLE_UNDERLAYS.has(def.id)) def.layer = 4;
        else if (def.id === 'parasol') def.layer = 3;
        else def.layer = 1;
      }
      def.bigTree = BIG_TREES.has(def.id);
      DEFS[def.id] = def;
      return def;
    });
  }
  const ART_V = 12; // Change this number when the piece art files change.
  const isShape = it => DEFS[it.type].kind === 'shape';

  /* ---------- Fill patterns (shared by the board and thumbnails) ---------- */
  // Bed fills. Flowers and vegetables use the Figma bed art; greenery is a leafy planting.
  const GREENERY = {
    frame: '#ccdcc0', edge: '#4f7a4a', soil: '#e7eee0',
    tile: '<g fill="#cfe2bd" stroke="#4f7a4a" stroke-width=".9">' +
      '<path d="M12 5c4 3 4 10 0 13c-4-3-4-10 0-13z"/><path d="M36 29c4 3 4 10 0 13c-4-3-4-10 0-13z"/>' +
      '<path d="M30 12c3-4 10-4 13 0c-3 4-10 4-13 0z"/><path d="M5 36c3-4 10-4 13 0c-3 4-10 4-13 0z"/></g>' +
      '<path d="M12 7v10M36 31v10M32 12h9M7 36h9" stroke="#7aa77a" stroke-width=".8"/>',
  };
  const FILLS = {
    flowers: ['Flowers', window.BED_ART.flowers],
    // Each fill keeps its own colors. Greenery uses the leafier Figma planting; vegetables use the simple leaf rows.
    vegetables: ['Vegetables', Object.assign({}, window.BED_ART.inground, { tile: GREENERY.tile })],
    greenery: ['Greenery', Object.assign({}, GREENERY, { tile: window.BED_ART.inground.tile })],
  };
  const fillArt = f => (FILLS[f] || FILLS.flowers)[1];

  let PATTERNS =
    '<pattern id="pv" width="48" height="48" patternUnits="userSpaceOnUse">' +
      '<rect width="48" height="48" fill="#ece2cf"/>' +
      '<path d="M0 .5H48M0 24.5H48M24.5 0V24M12.5 24V48M36.5 24V48" stroke="#c9b393" stroke-width="1.2" fill="none"/></pattern>' +
    '<pattern id="gravel" width="16" height="16" patternUnits="userSpaceOnUse">' +
      '<rect width="16" height="16" fill="#e6dfcf"/>' +
      '<circle cx="3" cy="4" r="1.4" fill="#b9ad94"/><circle cx="11" cy="2" r="1" fill="#c8bda6"/>' +
      '<circle cx="8" cy="10" r="1.5" fill="#a99c82"/><circle cx="14" cy="13" r="1.1" fill="#b9ad94"/>' +
      '<circle cx="2" cy="13" r="0.9" fill="#c8bda6"/></pattern>' +
    '<pattern id="bark" width="20" height="20" patternUnits="userSpaceOnUse">' +
      '<rect width="20" height="20" fill="#b8916b"/>' +
      '<path d="M2 4l5 2M11 3l4 3M4 12l4-2M13 13l5 1M7 17l3 2" stroke="#8a6446" stroke-width="1.6" stroke-linecap="round"/></pattern>' +
    '<pattern id="bedfill" width="36" height="36" patternUnits="userSpaceOnUse">' +
      '<rect width="36" height="36" fill="#f1f0e6"/>' +
      '<g fill="#d3e6b0" stroke="#2e6b3a" stroke-width=".9">' +
      '<path d="M9 4c3 2 3 7 0 9c-3-2-3-7 0-9z"/><path d="M27 22c3 2 3 7 0 9c-3-2-3-7 0-9z"/></g>' +
      '<path d="M9 6v6M27 24v6" stroke="#84AD45" stroke-width=".8"/></pattern>';

  PATTERNS += '<pattern id="lawn" width="34" height="34" patternUnits="userSpaceOnUse"><rect width="34" height="34" fill="#e2edd3"/>' +
    '<path d="M8 6C6 6.7 4.7 8.7 4 12C2.7 9.3 1.3 8.7 0 10M4 12C3.3 8.7 2.3 6.3 1 5M25 23C23 23.7 21.7 25.7 21 29C19.7 26.3 18.3 25.7 17 27M21 29C20.3 25.7 19.3 23.3 18 22" ' +
    'fill="none" stroke="#86b07a" stroke-linecap="round" stroke-linejoin="round"/></pattern>';

  PATTERNS += Object.entries(FILLS).map(([k, [, a]]) =>
    `<pattern id="fill-${k}" width="48" height="48" patternUnits="userSpaceOnUse"><rect width="48" height="48" fill="${a.soil}"/>${a.tile}</pattern>`).join('');

  /* ---------- Curve math (points in feet) ---------- */
  // Centripetal Catmull-Rom spline through the points, as cubic Bezier segments.
  // The centripetal form keeps turns smooth when the points are not evenly spaced.
  function segments(pts, closed, square = false) {
    if (square) return pts.slice(1).map((b, i) => {
      const a = pts[i], c = [a, [0, 1].map(k => a[k] + (b[k] - a[k]) / 3), [0, 1].map(k => a[k] + 2 * (b[k] - a[k]) / 3), b];
      c.edge = i;
      return c;
    });
    if (!closed) return roundSegments(pts);
    const n = pts.length, out = [];
    // An open curve gets a mirrored point past each end, so that the ends get a tangent too.
    const get = i => {
      if (closed) return pts[(i + n) % n];
      if (i < 0) return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
      if (i > n - 1) return [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]];
      return pts[i];
    };
    const dist = (a, b) => Math.max(1e-4, Math.hypot(b[0] - a[0], b[1] - a[1]));
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      const d1 = dist(p0, p1), d2 = dist(p1, p2), d3 = dist(p2, p3);
      const r1 = Math.sqrt(d1), r2 = Math.sqrt(d2), r3 = Math.sqrt(d3);
      const c1 = [0, 1].map(k => (d1 * p2[k] - d2 * p0[k] + (2 * d1 + 3 * r1 * r2 + d2) * p1[k]) / (3 * r1 * (r1 + r2)));
      const c2 = [0, 1].map(k => (d3 * p1[k] - d2 * p3[k] + (2 * d3 + 3 * r3 * r2 + d2) * p2[k]) / (3 * r3 * (r3 + r2)));
      out.push([p1, c1, c2, p2]);
    }
    return out;
  }
  // An open path (a walkway) is straight runs joined by round corners. A point can carry a
  // third value, its corner radius in feet. Without it, the corner is as round as fits.
  function cornerAt(pts, i) {
    const n = pts.length, A = pts[i - 1], P = pts[i], B = pts[i + 1];
    const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
    if (la < 1e-6 || lb < 1e-6) return null;
    const u = [(A[0] - P[0]) / la, (A[1] - P[1]) / la], v = [(B[0] - P[0]) / lb, (B[1] - P[1]) / lb];
    const phi = Math.acos(Math.min(1, Math.max(-1, u[0] * v[0] + u[1] * v[1])));
    if (phi > Math.PI - 0.01) return null; // A straight run: no corner.
    // A run between two corners is shared, so each corner can use half of it.
    const tmax = Math.min(i - 1 === 0 ? la : la / 2, i + 1 === n - 1 ? lb : lb / 2);
    const tanh = Math.tan(phi / 2), rmax = tmax * tanh;
    const r = typeof P[2] === 'number' ? Math.min(Math.max(P[2], 0), rmax) : rmax;
    const t = r / tanh;
    return { P, u, v, phi, r, rmax, T1: [P[0] + u[0] * t, P[1] + u[1] * t], T2: [P[0] + v[0] * t, P[1] + v[1] * t] };
  }
  function roundSegments(pts) {
    const n = pts.length, out = [];
    const line = (a, b, edge) => {
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) return;
      const c = [a, [0, 1].map(k => a[k] + (b[k] - a[k]) / 3), [0, 1].map(k => a[k] + 2 * (b[k] - a[k]) / 3), b];
      c.edge = edge;
      out.push(c);
    };
    const arc = (C, r, a0, a1, edge) => {
      const k = 4 / 3 * Math.tan((a1 - a0) / 4);
      const p0 = [C[0] + r * Math.cos(a0), C[1] + r * Math.sin(a0)], p3 = [C[0] + r * Math.cos(a1), C[1] + r * Math.sin(a1)];
      const c = [p0, [p0[0] - k * r * Math.sin(a0), p0[1] + k * r * Math.cos(a0)], [p3[0] + k * r * Math.sin(a1), p3[1] - k * r * Math.cos(a1)], p3];
      c.edge = edge;
      out.push(c);
    };
    let cur = pts[0];
    for (let i = 1; i < n - 1; i++) {
      const c = cornerAt(pts, i);
      if (!c || c.r < 1e-3) { line(cur, pts[i], i - 1); cur = pts[i]; continue; }
      line(cur, c.T1, i - 1);
      const bx = c.u[0] + c.v[0], by = c.u[1] + c.v[1], bl = Math.hypot(bx, by), d = c.r / Math.sin(c.phi / 2);
      const C = [c.P[0] + bx / bl * d, c.P[1] + by / bl * d];
      const a0 = Math.atan2(c.T1[1] - C[1], c.T1[0] - C[0]);
      let delta = Math.atan2(c.T2[1] - C[1], c.T2[0] - C[0]) - a0;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      // Split the turn at its middle, so that each half belongs to one point pair.
      arc(C, c.r, a0, a0 + delta / 2, i - 1);
      arc(C, c.r, a0 + delta / 2, a0 + delta, i);
      cur = c.T2;
    }
    line(cur, pts[n - 1], n - 2);
    return out;
  }
  function pathD(pts, closed, scale = PX, square = false) {
    const s = p => `${(p[0] * scale).toFixed(1)} ${(p[1] * scale).toFixed(1)}`;
    if (square) return `M${pts.map(s).join('L')}`;
    const segs = segments(pts, closed);
    return `M${s(pts[0])}` + segs.map(([, c1, c2, p2]) => `C${s(c1)} ${s(c2)} ${s(p2)}`).join('') + (closed ? 'Z' : '');
  }
  function cubic(seg, t) {
    const [a, b, c, d] = seg, u = 1 - t;
    return [0, 1].map(k => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]);
  }
  // Points along the curve, each tagged with the segment it belongs to.
  function sample(pts, closed, steps = 16, square = false) {
    const out = [];
    segments(pts, closed, square).forEach((seg, i) => {
      for (let k = 0; k < steps; k++) out.push({ p: cubic(seg, k / steps), seg: seg.edge ?? i });
    });
    if (!closed) out.push({ p: pts[pts.length - 1], seg: pts.length - 2 });
    return out;
  }
  function curveLength(pts, closed, square = false) {
    const s = sample(pts, closed, 16, square).map(o => o.p);
    if (closed) s.push(s[0]);
    let L = 0;
    for (let i = 1; i < s.length; i++) L += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
    return L;
  }
  function curveArea(pts) {
    const s = sample(pts, true).map(o => o.p);
    let A = 0;
    for (let i = 0; i < s.length; i++) {
      const [x1, y1] = s[i], [x2, y2] = s[(i + 1) % s.length];
      A += x1 * y2 - x2 * y1;
    }
    return Math.abs(A) / 2;
  }
  function ptsBox(pts) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }

  /* ---------- Generated art ---------- */
  let clipCount = 0; // Each water feature needs its own clip path id.
  function shapeInner(type, pts, width, surface, bedFill) {
    if (WALLS.has(type)) {
      // A solid wall band. Square caps and miter joins keep every corner square, a closed room too.
      const d = pathD(pts, false, PX, true), W = width * PX;
      const common = `d="${d}" fill="none" stroke-linecap="square" stroke-linejoin="miter" stroke-miterlimit="10"`;
      return `<path ${common} stroke="#7a6248" stroke-width="${W + 2.5}"/><path ${common} stroke="#d9c6a5" stroke-width="${W}"/>`;
    }
    if (type === 'lawn') {
      return `<path d="${pathD(pts, true)}" fill="url(#lawn)" stroke="#5f8f5a" stroke-width="2" stroke-linejoin="round"/>`;
    }
    if (type === 'water-feature') {
      // Water with white ripples and a lily pad. The two .ripple rings animate on hover.
      const b = ptsBox(pts), cx = (b.x0 + b.x1) / 2 * PX - (b.x1 - b.x0) * PX * 0.05, cy = (b.y0 + b.y1) / 2 * PX + (b.y1 - b.y0) * PX * 0.05;
      const m = Math.min(b.x1 - b.x0, b.y1 - b.y0) * PX, lx = cx + (b.x1 - b.x0) * PX * 0.27, ly = cy - (b.y1 - b.y0) * PX * 0.2, lr = Math.min(10, m * 0.12);
      const rings = [[0.19, 0.95, 1.6], [0.4, 0.75, 1.5], [0.6, 0.5, 1.4]]
        .map(([f, o, w]) => `<ellipse cx="${cx}" cy="${cy}" rx="${m * f * 0.75}" ry="${m * f * 0.5}" fill="none" stroke="#ffffff" stroke-width="${w}" stroke-opacity="${o}" pointer-events="none"/>`).join('');
      // The ripples and the lily pad are clipped to the water, so nothing floats past its edge.
      const d = pathD(pts, true), id = `water-clip-${++clipCount}`;
      return `<clipPath id="${id}"><path d="${d}"/></clipPath>` +
        `<path d="${d}" fill="#C9E0E6" stroke="#5A8A96" stroke-width="2" stroke-linejoin="round"/>` +
        `<g clip-path="url(#${id})">${rings}` +
        `<ellipse cx="${lx}" cy="${ly}" rx="${lr}" ry="${lr * 0.7}" fill="#DAE8C6" stroke="#3E6E42" pointer-events="none"/>` +
        `<path d="M${lx} ${ly}L${lx + lr * 0.8} ${ly - lr * 0.4}" stroke="#3E6E42" pointer-events="none"/>` +
        [0, 1].map(() => `<ellipse class="ripple" cx="${cx}" cy="${cy}" rx="${m * 0.3}" ry="${m * 0.2}"/>`).join('') + '</g>' +
        `<path d="${d}" fill="none" stroke="#5A8A96" stroke-width="2" stroke-linejoin="round" pointer-events="none"/>`;
    }
    if (type === 'curved-bed') {
      const k = FILLS[bedFill] ? bedFill : 'flowers';
      return `<path d="${pathD(pts, true)}" fill="url(#fill-${k})" stroke="${fillArt(k).edge}" stroke-width="3" stroke-linejoin="round"/>`;
    }
    // Miter joins keep a corner with radius 0 square. Round corners are arcs, so the join does not show there.
    const d = pathD(pts, false), W = width * PX;
    const common = `d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="miter" stroke-miterlimit="10"`;
    const hit = `<path ${common} stroke="transparent" stroke-width="${W}" pointer-events="stroke"/>`;
    if (surface === 'stones') {
      // Each stone is a zero-length dash with a round cap, so stones need round caps on every path shape.
      const r = W * 0.78, dash = `0 ${(W * 1.3).toFixed(1)}`;
      const dots = `d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
      return hit +
        `<path ${dots} stroke="#a8977a" stroke-width="${r + 3}" stroke-dasharray="${dash}" pointer-events="none"/>` +
        `<path ${dots} stroke="#ddd4c1" stroke-width="${r}" stroke-dasharray="${dash}" pointer-events="none"/>`;
    }
    const fill = { gravel: 'url(#gravel)', pavers: 'url(#pv)', bark: 'url(#bark)' }[surface] || 'url(#gravel)';
    const edge = { gravel: '#a8977a', pavers: '#a88d68', bark: '#7d5c41' }[surface] || '#a8977a';
    return `<path ${common} stroke="${edge}" stroke-width="${W + 3}"/><path ${common} stroke="${fill}" stroke-width="${W}"/>`;
  }

  // A standalone SVG of a curved shape, for library thumbnails and the drag ghost.
  function shapeSvg(type) {
    const pts = SHAPE_POINTS[type];
    const width = WALLS.has(type) ? 0.5 : 3, pad = CLOSED.has(type) ? 0.3 : width / 2 + 0.3;
    const b = ptsBox(pts);
    const x = (b.x0 - pad) * PX, y = (b.y0 - pad) * PX, w = (b.x1 - b.x0 + 2 * pad) * PX, h = (b.y1 - b.y0 + 2 * pad) * PX;
    return `<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><defs>${PATTERNS}</defs>${shapeInner(type, pts, width, 'gravel', 'flowers')}</svg>`;
  }

  // One hedge shrub from the Figma hedge pieces, drawn in a 48 x 48 cell. Every shrub keeps this outline.
  const SHRUB = '<path d="M43.85 24C45.66 30.7 43.17 35.49 36.38 38.37C31.84 43.85 26.24 45.03 19.58 41.91C12.12 42.05 7.63 38.74 6.11 31.97C1.34 26.66 1.34 21.34 6.11 16.03C7.63 9.26 12.12 5.95 19.58 6.09C26.24 2.97 31.84 4.15 36.38 9.63C43.17 12.51 45.66 17.3 43.85 24Z" stroke="#4d8f6a" stroke-width="1.5" stroke-linejoin="round"/>';
  // The leaf lines inside a shrub: curved strokes, evenly spaced like the flowers in a bed.
  // Five sit on a ring and one sits in the middle. Each shrub turns the ring and tilts, sizes,
  // and bends its strokes a little differently. The same shrub number always gets the same lines.
  function shrubLines(k) {
    let seed = k * 9301 + 49297;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const f = n => n.toFixed(1);
    const spin = rnd() * Math.PI * 2;
    const spots = [[24, 24, spin + Math.PI / 2]];
    for (let j = 0; j < 5; j++) {
      const a = spin + j * Math.PI * 2 / 5;
      spots.push([24 + Math.cos(a) * 11, 24 + Math.sin(a) * 10, a + Math.PI / 2]);
    }
    let d = '';
    for (const [cx, cy, along] of spots) {
      // Each stroke runs along the ring and bows outward, like the edge of a leaf.
      const t = along + (rnd() - 0.5) * 0.7, len = 2.6 + rnd() * 1.2, bow = len * (0.9 + rnd() * 0.5);
      const dx = Math.cos(t) * len, dy = Math.sin(t) * len;
      d += `M${f(cx - dx)} ${f(cy - dy)}Q${f(cx + dy / len * bow)} ${f(cy - dx / len * bow)} ${f(cx + dx)} ${f(cy + dy)}`;
    }
    return `<path d="${d}" fill="none" stroke="#4d8f6a" stroke-width=".9" stroke-linecap="round"/>`;
  }

  // Shared pieces of furniture art, in board pixels. A chair is 18 in wide and 15 in deep,
  // and it stands 12 in out from the edge of its table. The angle points from the table to the chair back.
  const CHAIR_W = 36, CHAIR_D = 30, CHAIR_OUT = 24;
  function chairArt(cx, cy, angle) {
    const w = CHAIR_W / 2, d = CHAIR_D / 2;
    return `<g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${angle - 90})">` +
      `<rect x="${-w}" y="${-d}" width="${CHAIR_W}" height="${CHAIR_D}" rx="7" fill="#eceef1" stroke="#6b7079" stroke-width="1.3"/>` +
      `<path d="M${-w + 4} ${d - 5}H${w - 4}" stroke="#6b7079" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M${-w + 4} ${d - 5}H${w - 4}" stroke="#d5d9de" stroke-width="2.6" stroke-linecap="round"/></g>`;
  }
  const plateArt = (x, y) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#ffffff" stroke="#6b7079" stroke-width=".9"/>` +
    `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="none" stroke="#c9ccd1" stroke-width=".7"/>`;
  // Five round petals around a yellow middle, in the colors of the garden flowers.
  function flowerArt(x, y) {
    let p = '';
    for (let k = 0; k < 5; k++) {
      const t = (k * 72 - 90) * Math.PI / 180;
      p += `<circle cx="${(x + Math.cos(t) * 4.5).toFixed(1)}" cy="${(y + Math.sin(t) * 4.5).toFixed(1)}" r="3.6" fill="#f2b8a2" stroke="#b96e52" stroke-width=".8"/>`;
    }
    return `<circle cx="${x - 8}" cy="${y + 5}" r="3" fill="#b7d3bf" stroke="#2d6b4f" stroke-width=".8"/>` + p +
      `<circle cx="${x}" cy="${y}" r="2.4" fill="#f4d27a" stroke="#b98a2e" stroke-width=".7"/>`;
  }
  // A teddy bear seen from above: ears, head, body, paws, and a little snout.
  function teddyArt(x, y) {
    const f = 'fill="#dcae7c" stroke="#8b5e3c" stroke-width=".9"';
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(-12)">` +
      `<circle cx="-6" cy="12" r="3.6" ${f}/><circle cx="6" cy="12" r="3.6" ${f}/>` +
      `<circle cx="-8" cy="1" r="3.2" ${f}/><circle cx="8" cy="1" r="3.2" ${f}/>` +
      `<ellipse cx="0" cy="4" rx="7" ry="8.5" ${f}/>` +
      `<ellipse cx="0" cy="5" rx="3.6" ry="4.6" fill="#f1d6b3"/>` +
      `<circle cx="-5.2" cy="-10.5" r="2.8" ${f}/><circle cx="5.2" cy="-10.5" r="2.8" ${f}/>` +
      `<circle cx="-5.2" cy="-10.5" r="1.3" fill="#f2b8a2"/><circle cx="5.2" cy="-10.5" r="1.3" fill="#f2b8a2"/>` +
      `<circle cx="0" cy="-6.5" r="6" ${f}/>` +
      `<ellipse cx="0" cy="-4.4" rx="2.6" ry="2" fill="#f1d6b3" stroke="#8b5e3c" stroke-width=".6"/>` +
      `<circle cx="0" cy="-5" r=".9" fill="#5a3b26"/>` +
      `<circle cx="-2.4" cy="-8" r=".8" fill="#5a3b26"/><circle cx="2.4" cy="-8" r=".8" fill="#5a3b26"/></g>`;
  }
  // Leaves from the garden round planter art, drawn around (24, 24) in a 48 x 48 box.
  const HOUSE_LEAVES = '<path d="M24 24C29.4267 27.1067 34.3867 27.1067 38.88 24C34.3867 20.8934 29.4267 20.8934 24 24Z" fill="#F1F0E6" stroke="#2E6B3A"/><path d="M24 24H38.88" stroke="#84AD45" stroke-width="0.7"/><path d="M24 24C25.1867 31.6667 29.03 36.48 35.53 38.44C35.0567 31.6733 31.2133 26.86 24 24Z" fill="#D3E6B0" stroke="#2E6B3A"/><path d="M24 24L35.53 38.44" stroke="#84AD45" stroke-width="0.7"/><path d="M24 24C19.7733 28.6 18.6766 33.4367 20.71 38.51C24.73 34.81 25.8266 29.9733 24 24Z" fill="#F1F0E6" stroke="#2E6B3A"/><path d="M24 24L20.71 38.51" stroke="#84AD45" stroke-width="0.7"/><path d="M24 24C16.26 23.46 10.7133 26.1433 7.35999 32.05C14.0667 33.09 19.6133 30.4066 24 24Z" fill="#D3E6B0" stroke="#2E6B3A"/><path d="M24 24L7.35999 32.05" stroke="#84AD45" stroke-width="0.7"/><path d="M24 24C20.4467 18.86 15.9734 16.72 10.58 17.58C13.2934 22.32 17.7667 24.46 24 24Z" fill="#F1F0E6" stroke="#2E6B3A"/><path d="M24 24L10.58 17.58" stroke="#84AD45" stroke-width="0.7"/><path d="M24 24C26.24 16.5667 24.85 10.5667 19.83 6C17.3367 12.3067 18.7267 18.3067 24 24Z" fill="#D3E6B0" stroke="#2E6B3A"/><path d="M24 24L19.83 6" stroke="#84AD45" stroke-width="0.7"/><path d="M24 24C29.8 21.6733 32.88 17.7833 33.24 12.33C28.0133 13.93 24.9333 17.82 24 24Z" fill="#F1F0E6" stroke="#2E6B3A"/><path d="M24 24L33.24 12.33" stroke="#84AD45" stroke-width="0.7"/>';
  // A small potted plant: five leaves around the middle.
  function plantArt(x, y, r) {
    let p = '';
    for (let k = 0; k < 5; k++) {
      const a = k * 72 - 90, t = a * Math.PI / 180;
      p += `<ellipse cx="${(x + Math.cos(t) * r * 0.5).toFixed(1)}" cy="${(y + Math.sin(t) * r * 0.5).toFixed(1)}" rx="${(r * 0.5).toFixed(1)}" ry="${(r * 0.25).toFixed(1)}" transform="rotate(${a} ${(x + Math.cos(t) * r * 0.5).toFixed(1)} ${(y + Math.sin(t) * r * 0.5).toFixed(1)})" fill="#b7d3bf" stroke="#2d6b4f" stroke-width=".8"/>`;
    }
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#e8c2a8" stroke="#a8765a" stroke-width=".9"/>` + p;
  }
  function fruitBowl(x, y) {
    return `<circle cx="${x}" cy="${y}" r="10" fill="#ffffff" stroke="#6b7079" stroke-width="1"/>` +
      `<circle cx="${x - 3}" cy="${y - 2}" r="3.4" fill="#f2b8a2" stroke="#b96e52" stroke-width=".8"/>` +
      `<circle cx="${x + 3.5}" cy="${y - 1}" r="3.4" fill="#f4d27a" stroke="#b98a2e" stroke-width=".8"/>` +
      `<circle cx="${x}" cy="${y + 3.5}" r="3.4" fill="#b7d3bf" stroke="#2d6b4f" stroke-width=".8"/>`;
  }

  function customSvg(type, wFt, hFt, opts = {}) {
    const W = wFt * PX, H = hFt * PX;
    const open = `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
    if (type === 'round-table') {
      // A rim of fixed width and two cups that keep their size, from the Figma round table.
      const c = W / 2, r = c - 1;
      return open + `<circle cx="${c}" cy="${c}" r="${r}" fill="#c9ccd1" stroke="#6b7079" stroke-width="1.5"/>` +
        `<circle cx="${c}" cy="${c}" r="${r - 5}" fill="#eceef1" stroke="#6b7079"/>` +
        `<circle cx="${c - 6}" cy="${c + 3}" r="5" fill="#f0cab5" stroke="#b96e52"/>` +
        `<circle cx="${c + 10}" cy="${c - 5}" r="3.5" fill="#eceef1" stroke="#6b7079"/></svg>`;
    }
    if (type === 'rect-table' && SPACE !== 'home') {
      // A wood top with planks about every 5 in, the same look as the Figma coffee table.
      const n = Math.max(2, Math.round((H - 12) / 4.6));
      let planks = '';
      for (let k = 1; k < n; k++) planks += `M6 ${6 + k * (H - 12) / n}H${W - 6}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="2" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>` +
        `<path d="${planks}" stroke="#b28964" stroke-width=".8" stroke-linecap="round"/></svg>`;
    }
    if (type === 'door') {
      // A threshold across the wall, the door leaf standing open, and its swing.
      const t = 0.5 * PX, y = H - t, r = W - 2;
      return open + `<rect x="1" y="${y}" width="${W - 2}" height="${t - 1}" fill="#f3e6cf" stroke="#886649" stroke-width="1"/>` +
        `<path d="M${W - 1} ${y}A${r} ${r} 0 0 0 1 ${y - r}" fill="none" stroke="#886649" stroke-width="1" stroke-dasharray="3 3"/>` +
        `<rect x="1" y="${y - r}" width="4" height="${r}" rx="1" fill="#e7cca0" stroke="#886649" stroke-width="1.2"/></svg>`;
    }
    if (type === 'window') {
      // A frame across the wall with a double pane of glass.
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="#ffffff" stroke="#5f7f8a" stroke-width="1.2"/>` +
        `<rect x="4" y="${H / 2 - 2.5}" width="${W - 8}" height="5" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".8"/></svg>`;
    }
    if (type === 'opening') {
      // A threshold with no door: a gap in the wall.
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="#f3e6cf" stroke="#886649" stroke-width="1" stroke-dasharray="4 3"/></svg>`;
    }
    if (type === 'stairs') {
      // Treads about every 10 in, and an arrow that points up the stairs.
      const n = Math.max(2, Math.round(H / 20));
      let treads = '';
      for (let k = 1; k < n; k++) treads += `M2 ${(H * k / n).toFixed(1)}H${W - 2}`;
      const cx = W / 2;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<path d="${treads}" stroke="#b28964" stroke-width="1"/>` +
        `<path d="M${cx} ${H - 10}V12M${cx - 6} 20L${cx} 12L${cx + 6} 20" fill="none" stroke="#886649" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    if (type === 'counter' || type === 'island' || type === 'peninsula') {
      // A stone top with soft speckles. A counter has a backsplash along the back edge.
      // An island has chairs along the front, which stand out past the top, and a bowl of fruit.
      const seats = type !== 'counter', top = seats ? Math.max(PX, H - CHAIR_OUT) : H;
      let dots = '';
      for (let k = 0; k < Math.round(W * top / 90); k++) {
        // An even, random-looking spread (the R2 sequence), so the dots do not form lines.
        const x = 5 + ((k * 0.7548777 + 0.31) % 1) * (W - 10), y = 7 + ((k * 0.5698403 + 0.17) % 1) * (top - 12);
        dots += `M${x.toFixed(1)} ${y.toFixed(1)}h${k % 3 ? '.01' : '1.4'}`;
      }
      let s = '';
      if (seats) {
        const n = Math.max(1, Math.floor(W / (2 * PX)));
        for (let k = 0; k < n; k++) s += chairArt(W * (k + 0.5) / n, top + CHAIR_OUT - CHAIR_D / 2, 90);
      }
      s += `<rect x="1" y="1" width="${W - 2}" height="${top - 2}" rx="2" fill="#ece6da" stroke="#857b6a" stroke-width="1.5"/>` +
        `<path d="${dots}" stroke="#c4baa7" stroke-width="2" stroke-linecap="round"/>`;
      if (type === 'counter') s += `<rect x="1" y="1" width="${W - 2}" height="3.5" fill="#d6cdbb" stroke="#857b6a" stroke-width="1"/>`;
      else s += fruitBowl(W / 2, top / 2);
      // A peninsula joins a wall or a counter at its left end.
      if (type === 'peninsula') s += `<rect x="1" y="1" width="3.5" height="${top - 2}" fill="#d6cdbb" stroke="#857b6a" stroke-width="1"/>`;
      return open + s + '</svg>';
    }
    if (type === 'butcher-block') {
      // A wood top made of glued strips that run the long way, in alternate tones.
      const long = W >= H, n = Math.max(4, Math.round((long ? H : W) / 6));
      let strips = '';
      for (let k = 0; k < n; k++) {
        const a = 2 + k * ((long ? H : W) - 4) / n, b = ((long ? H : W) - 4) / n;
        const fill = ['#d9a86c', '#c98f55', '#e2b77e', '#cf9a60'][k % 4];
        strips += long ? `<rect x="2" y="${a.toFixed(1)}" width="${W - 4}" height="${b.toFixed(1)}" fill="${fill}"/>`
          : `<rect x="${a.toFixed(1)}" y="2" width="${b.toFixed(1)}" height="${H - 4}" fill="${fill}"/>`;
      }
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#c98f55" stroke="#7a5332" stroke-width="1.5"/>` +
        strips + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="none" stroke="#7a5332" stroke-width="1.5"/></svg>`;
    }
    if (type === 'balcony') {
      // Deck boards, and a railing with posts on three sides. The open top edge meets the house.
      let boards = '', posts = '';
      for (let y = 8; y < H - 4; y += 8) boards += `M4 ${y}H${W - 4}`;
      const pts = [[3, H - 3], [W - 3, H - 3]];
      for (let y = 3; y < H - 20; y += 4 * PX) pts.push([3, y], [W - 3, y]);
      for (let x = 4 * PX; x < W - 20; x += 4 * PX) pts.push([x, H - 3]);
      for (const [x, y] of pts) posts += `<rect x="${x - 3}" y="${y - 3}" width="6" height="6" rx="1" fill="#ffffff" stroke="#6b7079" stroke-width="1"/>`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="#ead3ad" stroke="#886649" stroke-width="1"/>` +
        `<path d="${boards}" stroke="#c9a87c" stroke-width=".9"/>` +
        `<path d="M3 1V${H - 3}H${W - 3}V1" fill="none" stroke="#6b7079" stroke-width="2.6" stroke-linejoin="round"/>` + posts + '</svg>';
    }
    if (type === 'recliner') {
      // A tan chair with the back and the footrest out. The footrest shows the room the chair needs when it reclines.
      const aw = Math.min(13, W * 0.18), bodyH = Math.min(H * 0.64, 40 / 12 * PX);
      return open + `<rect x="${aw + 3}" y="${bodyH - 4}" width="${W - 2 * aw - 6}" height="${H - bodyH + 2}" rx="7" fill="#f0dcc0" stroke="#8b5e3c" stroke-width="1.2"/>` +
        `<path d="M${aw + 10} ${bodyH + 4}Q${W / 2} ${bodyH + 8} ${W - aw - 10} ${bodyH + 4}" fill="none" stroke="#d2b48f" stroke-width="1" stroke-linecap="round"/>` +
        `<rect x="1" y="1" width="${W - 2}" height="${bodyH}" rx="11" fill="#dcb98f" stroke="#8b5e3c" stroke-width="1.5"/>` +
        `<rect x="${aw}" y="5" width="${W - 2 * aw}" height="${Math.min(18, bodyH * 0.25)}" rx="7" fill="#e6c9a5" stroke="#8b5e3c" stroke-width="1"/>` +
        `<rect x="${aw + 1}" y="${Math.min(18, bodyH * 0.25) + 7}" width="${W - 2 * aw - 2}" height="${bodyH - Math.min(18, bodyH * 0.25) - 10}" rx="7" fill="#f0dcc0" stroke="#8b5e3c" stroke-width="1"/>` +
        `<path d="M${aw / 2} 16V${bodyH - 6}M${W - aw / 2} 16V${bodyH - 6}" stroke="#c49c70" stroke-width="1" stroke-linecap="round"/></svg>`;
    }
    if (type === 'sheepskin') {
      // A soft cream pelt with four rounded legs, a short neck, and a tail, with curls of fleece.
      // The outline is drawn in a 100 x 66 box and stretched to fit the piece.
      const pelt = 'M8 33C6 27 9 24 14 23C12 16 6 8 3 5C10 4 18 9 24 14C40 9 60 9 76 14C82 9 90 4 97 5C94 10 88 17 86 23' +
        'C92 27 95 31 98 33C95 35 92 39 86 43C88 49 94 56 97 61C90 62 82 57 76 52C60 57 40 57 24 52C18 57 10 62 3 61C6 56 12 49 14 43C9 42 6 39 8 33Z';
      let curls = '';
      for (let k = 0; k < Math.round(W * H / 140); k++) {
        const x = W * (0.2 + ((k * 0.7548777 + 0.31) % 1) * 0.58), y = H * (0.25 + ((k * 0.5698403 + 0.17) % 1) * 0.5);
        curls += `M${x.toFixed(1)} ${y.toFixed(1)}q2 -3 4 0`;
      }
      return open + `<path d="${pelt}" transform="scale(${(W / 100).toFixed(3)} ${(H / 66).toFixed(3)})" fill="#f7f1e3" stroke="#b8ad9c" stroke-width="1.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
        `<path d="${curls}" fill="none" stroke="#ddd3bf" stroke-width="1" stroke-linecap="round"/></svg>`;
    }
    if (type === 'hearth-rug') {
      // A half-round rug. Its straight edge goes against the hearth.
      return open + `<path d="M1 1H${W - 1}A${W / 2 - 1} ${H - 2} 0 0 1 1 1Z" fill="#f2d6b8" stroke="#b96e52" stroke-width="1.3"/>` +
        `<path d="M9 1A${W / 2 - 9} ${H - 10} 0 0 0 ${W - 9} 1" fill="none" stroke="#c98f6a" stroke-width="1.6"/>` +
        `<path d="M${W * 0.3} 1A${W * 0.2} ${H * 0.5} 0 0 0 ${W * 0.7} 1" fill="#e9c3a0" stroke="#c98f6a" stroke-width="1"/></svg>`;
    }
    if (type === 'media-shelf') {
      // A slim wood shelf on the wall, with a soundbar, a game console, and a few books.
      const cy = H / 2;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.3"/>` +
        `<rect x="${W / 2 - Math.min(36, W * 0.3)}" y="${cy - 3}" width="${Math.min(72, W * 0.6)}" height="6" rx="3" fill="#3b3f45"/>` +
        `<rect x="${W - 24}" y="${cy - 6}" width="14" height="12" rx="2" fill="#ffffff" stroke="#6b7079" stroke-width=".9"/>` +
        `<rect x="8" y="${cy - 7}" width="4" height="14" rx=".8" fill="#f2b8a2" stroke="#b96e52" stroke-width=".7"/>` +
        `<rect x="12.6" y="${cy - 7}" width="3.4" height="14" rx=".8" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".7"/></svg>`;
    }
    if (type === 'console-table') {
      // A slim wood top with a lamp at one end and a tray for keys at the other.
      const cy = H / 2, r = Math.min(10, H * 0.3);
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="2" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>` +
        `<circle cx="${8 + r}" cy="${cy}" r="${r}" fill="#fdf0c8" stroke="#b98a2e" stroke-width="1"/>` +
        `<circle cx="${8 + r}" cy="${cy}" r="${r * 0.35}" fill="#f4d27a" stroke="#b98a2e" stroke-width=".8"/>` +
        `<ellipse cx="${W - 20}" cy="${cy}" rx="10" ry="${Math.min(6, H * 0.22)}" fill="#eceef1" stroke="#6b7079" stroke-width=".9"/>` +
        `<path d="M${W - 24} ${cy}l3 -2M${W - 18} ${cy + 1}l3 -2" stroke="#b98a2e" stroke-width="1.4" stroke-linecap="round"/></svg>`;
    }
    if (type === 'window-seat') {
      // A built-in wood base with a long cushion and a pillow at each end.
      const p = Math.min(18, H * 0.55);
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="6" fill="#cfe2d3" stroke="#4d8f6a" stroke-width="1"/>` +
        `<path d="M${W * 0.33} 6V${H - 6}M${W * 0.66} 6V${H - 6}" stroke="#a9c7b0" stroke-width="1"/>` +
        `<rect x="8" y="${H / 2 - p / 2}" width="${p}" height="${p}" rx="5" fill="#F0CAB5" stroke="#B96E52" stroke-width=".9" transform="rotate(-10 ${8 + p / 2} ${H / 2})"/>` +
        `<rect x="${W - 8 - p}" y="${H / 2 - p / 2}" width="${p}" height="${p}" rx="5" fill="#fdf0c8" stroke="#b98a2e" stroke-width=".9" transform="rotate(8 ${W - 8 - p / 2} ${H / 2})"/></svg>`;
    }
    if (type === 'floor-lamp') {
      // A soft pool of light around a round shade.
      const c = W / 2;
      return open + `<circle cx="${c}" cy="${c}" r="${c - 1}" fill="#fdf0c8" fill-opacity=".55"/>` +
        `<circle cx="${c}" cy="${c}" r="${c * 0.55}" fill="#fdf0c8" stroke="#b98a2e" stroke-width="1.2"/>` +
        `<circle cx="${c}" cy="${c}" r="${c * 0.2}" fill="#f4d27a" stroke="#b98a2e" stroke-width=".8"/></svg>`;
    }
    if (type === 'keyboard') {
      // A black case with white keys along the front edge, and black keys in groups of two and three.
      const kx = 6, kw = W - 12, ky = H * 0.38, kh = H - ky - 3, n = Math.round(kw / 3.6), ww = kw / n;
      let lines = '', blacks = '';
      for (let k = 1; k < n; k++) {
        lines += `M${(kx + k * ww).toFixed(1)} ${ky}V${ky + kh}`;
        if ([1, 2, 4, 5, 6].includes(k % 7)) blacks += `<rect x="${(kx + k * ww - ww * 0.3).toFixed(1)}" y="${ky}" width="${(ww * 0.6).toFixed(1)}" height="${(kh * 0.58).toFixed(1)}" fill="#2a2d31"/>`;
      }
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#3b3f45" stroke="#1f2226" stroke-width="1.2"/>` +
        `<rect x="${kx}" y="${ky}" width="${kw}" height="${kh}" fill="#ffffff" stroke="#1f2226" stroke-width=".8"/>` +
        `<path d="${lines}" stroke="#9aa0a8" stroke-width=".5"/>` + blacks +
        `<circle cx="12" cy="${ky / 2 + 1}" r="2" fill="#8a929b"/><circle cx="19" cy="${ky / 2 + 1}" r="2" fill="#8a929b"/>` +
        `<rect x="${W / 2 - 10}" y="${ky / 2 - 2}" width="20" height="6" rx="1" fill="#6f8f7a"/></svg>`;
    }
    if (type === 'guitar') {
      // A guitar that leans back on a stand, so its neck looks short. The stand legs show below the body.
      const k = Math.min(W / 36, H / 48);
      return open + `<g transform="translate(${(W - 36 * k) / 2} ${(H - 48 * k) / 2}) scale(${k.toFixed(3)})">` +
        '<path d="M18 40L5 46.5M18 40L31 46.5" stroke="#3b3f45" stroke-width="2" stroke-linecap="round"/>' +
        '<rect x="16.3" y="3" width="3.4" height="12" rx="1" fill="#6b4a2e" stroke="#3f2c1c" stroke-width=".8"/>' +
        '<rect x="15" y=".8" width="6" height="5" rx="1.2" fill="#3f2c1c"/>' +
        '<path d="M18 13C26 13 27 19 24.5 23C23.5 25 24 26 26 28C30 33 28 43 18 43C8 43 6 33 10 28C12 26 12.5 25 11.5 23C9 19 10 13 18 13Z" fill="#e0a868" stroke="#8b5e3c" stroke-width="1.1"/>' +
        '<circle cx="18" cy="26" r="3.6" fill="#3f2c1c"/>' +
        '<rect x="14" y="34" width="8" height="2.4" rx="1" fill="#6b4a2e"/>' +
        '<path d="M17 4V35M19 4V35" stroke="#f1ecE0" stroke-width=".35"/></g></svg>';
    }
    if (type === 'walk-in') {
      // Rods with clothes along the left and right walls, and shelves of folded clothes along the back.
      const tones = [['#cfe2d3', '#4d8f6a'], ['#f2b8a2', '#b96e52'], ['#cfe3ea', '#5f7f8a'], ['#fdf0c8', '#b98a2e'], ['#eceef1', '#6b7079']];
      const d = Math.min(2 * PX, W * 0.3), sd = Math.min(PX, H * 0.2);
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#f3e6cf" stroke="#886649" stroke-width="1.5"/>`;
      for (const x0 of [1, W - 1 - d]) {
        s += `<rect x="${x0}" y="1" width="${d}" height="${H - 2}" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>`;
        let k = x0 > 1 ? 2 : 0;
        for (let y = sd + 6; y < H - 6; y += 7, k++) {
          const [f, e] = tones[(k * 3) % tones.length];
          s += `<rect x="${x0 + 4}" y="${y - 2.5}" width="${d - 8}" height="5" rx="2.5" fill="${f}" stroke="${e}" stroke-width=".8"/>`;
        }
        s += `<path d="M${x0 + d / 2} 4V${H - 4}" stroke="#6b7079" stroke-width="1.6" stroke-linecap="round"/>`;
      }
      s += `<rect x="${1 + d}" y="1" width="${W - 2 - 2 * d}" height="${sd}" fill="#e7cca0" stroke="#886649" stroke-width=".9"/>`;
      let k = 0;
      for (let x = 4 + d; x < W - d - 14; x += 14, k++) {
        const [f, e] = tones[(k * 2 + 1) % tones.length];
        s += `<rect x="${x}" y="4" width="11" height="${sd - 7}" rx="1.5" fill="${f}" stroke="${e}" stroke-width=".8"/>` +
          `<path d="M${x + 1.5} ${4 + (sd - 7) / 2}H${x + 9.5}" stroke="${e}" stroke-width=".6"/>`;
      }
      return open + s + '</svg>';
    }
    if (type === 'office-chair') {
      // A five-star base with casters, a seat, and a curved back. The seat faces down.
      const c = W / 2, r = W / 2 - 3;
      let legs = '', wheels = '';
      for (let k = 0; k < 5; k++) {
        const t = (k * 72 + 90) * Math.PI / 180, x = c + Math.cos(t) * r, y = c + Math.sin(t) * r;
        legs += `M${c} ${c}L${x.toFixed(1)} ${y.toFixed(1)}`;
        wheels += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="#3b3f45"/>`;
      }
      return open + `<path d="${legs}" stroke="#5b6068" stroke-width="2.4" stroke-linecap="round"/>` + wheels +
        `<rect x="${c - W * 0.3}" y="${c - W * 0.22}" width="${W * 0.6}" height="${W * 0.52}" rx="8" fill="#6b7079" stroke="#3b3f45" stroke-width="1.2"/>` +
        `<rect x="${c - W * 0.24}" y="${c - W * 0.14}" width="${W * 0.48}" height="${W * 0.38}" rx="6" fill="#8a929b"/>` +
        `<path d="M${c - W * 0.32} ${c - W * 0.26}Q${c} ${c - W * 0.42} ${c + W * 0.32} ${c - W * 0.26}" fill="none" stroke="#3b3f45" stroke-width="5.5" stroke-linecap="round"/>` +
        `<path d="M${c - W * 0.32} ${c - W * 0.26}Q${c} ${c - W * 0.42} ${c + W * 0.32} ${c - W * 0.26}" fill="none" stroke="#6b7079" stroke-width="3" stroke-linecap="round"/></svg>`;
    }
    if (type === 'changing-table') {
      // A wood top with a padded changing mat and a basket of diapers.
      const pw = W * 0.62;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="5" y="4" width="${pw}" height="${H - 8}" rx="6" fill="#cfe3ea" stroke="#5f7f8a" stroke-width="1"/>` +
        `<rect x="10" y="9" width="${pw - 10}" height="${H - 18}" rx="4" fill="#e7f1f4" stroke="#5f7f8a" stroke-width=".8"/>` +
        `<rect x="${pw + 9}" y="6" width="${W - pw - 14}" height="${H - 12}" rx="3" fill="#f3e6cf" stroke="#886649" stroke-width=".9"/>` +
        `<path d="M${pw + 13} ${H / 2 - 4}H${W - 9}M${pw + 13} ${H / 2 + 1}H${W - 9}M${pw + 13} ${H / 2 + 6}H${W - 9}" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/></svg>`;
    }
    if (type === 'bunk-bed') {
      // The top bunk seen from above: a guard rail along one side, a ladder on the other, a pillow, and a blue quilt.
      const lh = Math.min(48, H * 0.3);
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="9" y="5" width="${W - 15}" height="${H - 10}" rx="4" fill="#fbf8f2" stroke="#b8ad9c" stroke-width="1"/>` +
        `<rect x="${W / 2 - 16}" y="10" width="32" height="18" rx="6" fill="#ffffff" stroke="#9aa0a8" stroke-width="1"/>` +
        `<rect x="9" y="38" width="${W - 15}" height="${H - 43}" rx="3" fill="#cfe3ea" stroke="#5f7f8a" stroke-width="1"/>` +
        `<rect x="9" y="38" width="${W - 15}" height="10" rx="3" fill="#b5d3de" stroke="#5f7f8a" stroke-width="1"/>` +
        `<rect x="1" y="1" width="6" height="${H - 2}" rx="2" fill="#cea475" stroke="#886649" stroke-width="1"/>` +
        `<rect x="${W - 7}" y="${H * 0.5}" width="6" height="${lh}" rx="1.5" fill="#cea475" stroke="#886649" stroke-width="1"/>` +
        `<path d="M${W - 7} ${H * 0.5 + lh * 0.25}h6M${W - 7} ${H * 0.5 + lh * 0.5}h6M${W - 7} ${H * 0.5 + lh * 0.75}h6" stroke="#886649" stroke-width="1"/></svg>`;
    }
    if (type === 'toy-chest') {
      // A wood chest with a lid, a handle at each end, and a ball and blocks on top.
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#cfe2d3" stroke="#4d8f6a" stroke-width="1.5"/>` +
        `<rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="2" fill="#e3efe5" stroke="#4d8f6a" stroke-width=".9"/>` +
        `<path d="M1 ${H / 2 - 4}V${H / 2 + 4}M${W - 1} ${H / 2 - 4}V${H / 2 + 4}" stroke="#4d8f6a" stroke-width="3" stroke-linecap="round"/>` +
        `<circle cx="${W * 0.3}" cy="${H / 2}" r="${Math.min(7, H * 0.22)}" fill="#f2b8a2" stroke="#b96e52" stroke-width=".9"/>` +
        `<path d="M${W * 0.3 - 5} ${H / 2}H${W * 0.3 + 5}" stroke="#ffffff" stroke-width="1.4"/>` +
        `<rect x="${W * 0.6}" y="${H / 2 - 6}" width="8" height="8" rx="1" fill="#f4d27a" stroke="#b98a2e" stroke-width=".8"/>` +
        `<rect x="${W * 0.6 + 6}" y="${H / 2 - 1}" width="8" height="8" rx="1" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".8" transform="rotate(14 ${W * 0.6 + 10} ${H / 2 + 3})"/></svg>`;
    }
    if (type === 'linen-cabinet') {
      // A wood cabinet with stacks of folded towels on top.
      const tw = Math.min(16, W * 0.32), th = H - 14;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 10}" rx="1" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>` +
        `<rect x="${W * 0.3 - tw / 2}" y="7" width="${tw}" height="${th}" rx="2" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".9"/>` +
        `<path d="M${W * 0.3 - tw / 2 + 2} ${7 + th / 2}H${W * 0.3 + tw / 2 - 2}" stroke="#5f7f8a" stroke-width=".6"/>` +
        `<rect x="${W * 0.7 - tw / 2}" y="7" width="${tw}" height="${th}" rx="2" fill="#ffffff" stroke="#6b7079" stroke-width=".9"/>` +
        `<path d="M${W * 0.7 - tw / 2 + 2} ${7 + th / 2}H${W * 0.7 + tw / 2 - 2}" stroke="#9aa0a8" stroke-width=".6"/>` +
        `<path d="M${W / 2} ${H - 6}V${H - 1}" stroke="#886649" stroke-width="1"/></svg>`;
    }
    if (type === 'towel-bar') {
      // A bar on the wall with a towel folded over it.
      return open + `<path d="M2 ${H / 2}H${W - 2}" stroke="#6b7079" stroke-width="2" stroke-linecap="round"/>` +
        `<rect x="${W * 0.15}" y="1" width="${W * 0.7}" height="${H - 2}" rx="1.5" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".9"/></svg>`;
    }
    if (type === 'shoe-bench') {
      // Shoes peek out from under the front edge of a cushioned bench.
      const bh = H - 6, tones = [['#3b3f45', '#1f2226'], ['#f2b8a2', '#b96e52'], ['#cfe3ea', '#5f7f8a'], ['#e7cca0', '#886649']];
      let shoes = '', k = 0;
      for (let x = 10; x < W - 10; x += 13, k++) {
        const [f, e] = tones[k % tones.length];
        shoes += `<ellipse cx="${x}" cy="${H - 5}" rx="3" ry="4" fill="${f}" stroke="${e}" stroke-width=".8"/><ellipse cx="${x + 6}" cy="${H - 5}" rx="3" ry="4" fill="${f}" stroke="${e}" stroke-width=".8"/>`;
      }
      return open + shoes + `<rect x="1" y="1" width="${W - 2}" height="${bh}" rx="3" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${bh - 6}" rx="5" fill="#cfe2d3" stroke="#4d8f6a" stroke-width="1"/>` +
        `<path d="M${W / 2} 6V${bh - 1}" stroke="#a9c7b0" stroke-width="1"/></svg>`;
    }
    if (type === 'coat-rack') {
      // Coats hang around a center pole, seen from above.
      const c = W / 2, tones = [['#5f7f8a', '#3f5a63'], ['#f2b8a2', '#b96e52'], ['#cfe2d3', '#4d8f6a'], ['#e7cca0', '#886649']];
      let coats = '';
      for (let k = 0; k < 4; k++) {
        const a = k * 90 + 20, t = a * Math.PI / 180, x = c + Math.cos(t) * c * 0.48, y = c + Math.sin(t) * c * 0.48;
        const [f, e] = tones[k];
        coats += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(c * 0.42).toFixed(1)}" ry="${(c * 0.2).toFixed(1)}" transform="rotate(${a + 90} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${f}" stroke="${e}" stroke-width=".9"/>`;
      }
      return open + `<circle cx="${c}" cy="${c}" r="${c - 1}" fill="none" stroke="#b8ad9c" stroke-width="1" stroke-dasharray="3 3"/>` + coats +
        `<circle cx="${c}" cy="${c}" r="4" fill="#cea475" stroke="#886649" stroke-width="1"/></svg>`;
    }
    if (type === 'water-heater') {
      // A round white tank, with a hot pipe and a cold pipe on top.
      const c = W / 2;
      return open + `<circle cx="${c}" cy="${c}" r="${c - 1}" fill="#f4f5f6" stroke="#6b7079" stroke-width="1.5"/>` +
        `<circle cx="${c}" cy="${c}" r="${c * 0.62}" fill="none" stroke="#c9ccd1" stroke-width="1"/>` +
        `<circle cx="${c - c * 0.32}" cy="${c - c * 0.2}" r="3.2" fill="#f2b8a2" stroke="#b96e52" stroke-width="1"/>` +
        `<circle cx="${c + c * 0.32}" cy="${c - c * 0.2}" r="3.2" fill="#cfe3ea" stroke="#5f7f8a" stroke-width="1"/>` +
        `<circle cx="${c}" cy="${c + c * 0.3}" r="2.4" fill="#c9ccd1" stroke="#6b7079" stroke-width=".9"/></svg>`;
    }
    if (type === 'furnace') {
      // A steel cabinet with the supply duct on top and vents along the front.
      const dw = W * 0.6;
      let vents = '';
      for (let x = 8; x < W - 6; x += 4) vents += `M${x} ${H - 9}V${H - 4}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#dfe2e5" stroke="#5b6068" stroke-width="1.5"/>` +
        `<rect x="${(W - dw) / 2}" y="6" width="${dw}" height="${H * 0.55}" rx="1" fill="#c3c8cd" stroke="#5b6068" stroke-width="1"/>` +
        `<path d="M${(W - dw) / 2} 6L${(W + dw) / 2} ${6 + H * 0.55}M${(W + dw) / 2} 6L${(W - dw) / 2} ${6 + H * 0.55}" stroke="#8a929b" stroke-width=".8"/>` +
        `<path d="${vents}" stroke="#5b6068" stroke-width="1.2" stroke-linecap="round"/></svg>`;
    }
    if (type === 'electrical-panel') {
      // The panel on the wall at the top, and a dashed area in front of it that must stay clear.
      const pw = Math.min(28, W - 4), ph = 8;
      let breakers = '';
      for (let x = (W - pw) / 2 + 4; x < (W + pw) / 2 - 2; x += 3.5) breakers += `M${x} 3V${ph - 1}`;
      return open + `<rect x="1" y="${ph}" width="${W - 2}" height="${H - ph - 1}" fill="#fdf0c8" fill-opacity=".5" stroke="#b98a2e" stroke-width="1.2" stroke-dasharray="5 3"/>` +
        `<path d="M${W / 2} ${ph + 12}L${W / 2 - 7} ${ph + 24}H${W / 2 + 7}Z" fill="#f4d27a" stroke="#b98a2e" stroke-width="1" stroke-linejoin="round"/>` +
        `<path d="M${W / 2 + 1} ${ph + 15}L${W / 2 - 2} ${ph + 20}H${W / 2 + 1}L${W / 2 - 1} ${ph + 23}" fill="none" stroke="#8a6a2a" stroke-width=".9" stroke-linejoin="round"/>` +
        `<rect x="${(W - pw) / 2}" y="1" width="${pw}" height="${ph}" rx="1" fill="#c3c8cd" stroke="#5b6068" stroke-width="1.2"/>` +
        `<path d="${breakers}" stroke="#5b6068" stroke-width="1"/></svg>`;
    }
    if (type === 'upper-cabinets') {
      // Cabinets on the wall, above the counter. A dashed outline keeps the counter below in view.
      let seams = '';
      const n = Math.max(1, Math.round(W / (1.5 * PX)));
      for (let k = 1; k < n; k++) seams += `M${(W * k / n).toFixed(1)} 3V${H - 3}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#f3e6cf" fill-opacity=".45" stroke="#886649" stroke-width="1.4" stroke-dasharray="5 3"/>` +
        `<path d="${seams}" stroke="#886649" stroke-width=".9" stroke-dasharray="3 3"/></svg>`;
    }
    if (type === 'pantry') {
      // A tall wood cabinet with two doors, and jars on the top shelf.
      const cy = (H - 6) / 2 + 2, r = Math.min(5, H * 0.14);
      let jars = '';
      for (let k = 0; k < 3; k++) jars += `<circle cx="${W * (k + 1) / 4}" cy="${cy}" r="${r}" fill="${['#fdf0c8', '#f2b8a2', '#cfe2d3'][k]}" stroke="${['#b98a2e', '#b96e52', '#4d8f6a'][k]}" stroke-width=".9"/>`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 10}" rx="1" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>` + jars +
        `<path d="M${W / 2} ${H - 6}V${H - 1}" stroke="#886649" stroke-width="1"/></svg>`;
    }
    if (type === 'bar-stool') {
      // A round wood seat inside a footrest ring.
      const c = W / 2;
      return open + `<circle cx="${c}" cy="${c}" r="${c - 1.5}" fill="none" stroke="#6b7079" stroke-width="1.8"/>` +
        `<circle cx="${c}" cy="${c}" r="${c * 0.72}" fill="#e7cca0" stroke="#886649" stroke-width="1.2"/>` +
        `<circle cx="${c}" cy="${c}" r="${c * 0.45}" fill="none" stroke="#cea475" stroke-width="1"/></svg>`;
    }
    if (type === 'wall-oven') {
      // A steel cabinet with a dark window in the door and a handle along the front.
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#dfe2e5" stroke="#5b6068" stroke-width="1.5"/>` +
        `<rect x="7" y="6" width="${W - 14}" height="${H - 17}" rx="2" fill="#4a4f56" stroke="#5b6068" stroke-width="1"/>` +
        `<path d="M10 9H${W * 0.45}" stroke="#8a929b" stroke-width="1" stroke-linecap="round"/>` +
        `<path d="M9 ${H - 5}H${W - 9}" stroke="#5b6068" stroke-width="2.4" stroke-linecap="round"/></svg>`;
    }
    if (type === 'microwave') {
      // A steel box on the wall above the range, with a dark window and a keypad.
      const kw = Math.min(14, W * 0.25);
      let keys = '';
      for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) keys += `M${W - kw - 4 + kw * (c + 1) / 3} ${8 + (H - 16) * r / 2}h.01`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#dfe2e5" stroke="#5b6068" stroke-width="1.5"/>` +
        `<rect x="5" y="5" width="${W - kw - 12}" height="${H - 10}" rx="2" fill="#4a4f56"/>` +
        `<rect x="${W - kw - 4}" y="5" width="${kw}" height="${H - 10}" rx="1.5" fill="#eceef1" stroke="#5b6068" stroke-width=".8"/>` +
        `<path d="${keys}" stroke="#5b6068" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    }
    if (type === 'tub' && opts.style === 'free') {
      // An oval tub that stands on its own, with a floor faucet at one end.
      return open + `<ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2 - 1}" ry="${H / 2 - 1}" fill="#ffffff" stroke="#6b7079" stroke-width="1.5"/>` +
        `<ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2 - 7}" ry="${H / 2 - 7}" fill="#d9e9ee" stroke="#6b7079" stroke-width="1"/>` +
        `<circle cx="${W / 2 + W / 2 - 20}" cy="${H / 2}" r="2.4" fill="#ffffff" stroke="#6b7079" stroke-width=".9"/>` +
        `<path d="M${W * 0.4} ${H * 0.38}q8 -3 16 0M${W * 0.5} ${H * 0.62}q8 -3 16 0" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round"/></svg>`;
    }
    if (type === 'toilet') {
      // A tank at the back, and a bowl with a seat at the front.
      return open + `<rect x="2" y="1" width="${W - 4}" height="${H * 0.26}" rx="3" fill="#ffffff" stroke="#6b7079" stroke-width="1.3"/>` +
        `<rect x="${W / 2 - 4}" y="${H * 0.07}" width="8" height="3" rx="1.5" fill="#c9ccd1"/>` +
        `<ellipse cx="${W / 2}" cy="${H * 0.58}" rx="${W / 2 - 3}" ry="${H * 0.38}" fill="#ffffff" stroke="#6b7079" stroke-width="1.3"/>` +
        `<ellipse cx="${W / 2}" cy="${H * 0.62}" rx="${W / 2 - 9}" ry="${H * 0.27}" fill="#e3eef2" stroke="#6b7079" stroke-width=".9"/></svg>`;
    }
    if (type === 'vanity') {
      // A wood cabinet with a stone top. One sink, or two when the vanity is 60 in wide or more.
      const n = W >= 5 * PX ? 2 : 1;
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="3" y="3" width="${W - 6}" height="${H - 9}" rx="2" fill="#ece6da" stroke="#857b6a" stroke-width="1"/>`;
      for (let k = 0; k < n; k++) {
        const cx = W * (k + 0.5) / n, cy = (H - 6) / 2 + 2, rx = Math.min(14, W / n / 2 - 6), ry = Math.min(10, (H - 6) / 2 - 5);
        s += `<ellipse cx="${cx}" cy="${cy + 1}" rx="${rx}" ry="${ry}" fill="#ffffff" stroke="#6b7079" stroke-width="1"/>` +
          `<circle cx="${cx}" cy="${cy + 2}" r="1.6" fill="#c9ccd1"/>` +
          `<path d="M${cx} 4V${cy - ry + 3}" stroke="#6b7079" stroke-width="1.6" stroke-linecap="round"/>`;
      }
      return open + s + '</svg>';
    }
    if (type === 'tub') {
      // A rim around a deep basin, with the drain and the faucet at one end.
      const soak = opts.style === '66';
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${soak ? H / 2 - 1 : 4}" fill="#ffffff" stroke="#6b7079" stroke-width="1.5"/>` +
        `<rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="${soak ? H / 2 - 6 : 14}" fill="#d9e9ee" stroke="#6b7079" stroke-width="1"/>` +
        `<circle cx="16" cy="${H / 2}" r="2.4" fill="#ffffff" stroke="#6b7079" stroke-width=".9"/>` +
        `<path d="M3 ${H / 2}H10" stroke="#6b7079" stroke-width="2" stroke-linecap="round"/>` +
        `<path d="M${W * 0.45} ${H * 0.35}q8 -3 16 0M${W * 0.55} ${H * 0.62}q8 -3 16 0" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round"/></svg>`;
    }
    if (type === 'shower') {
      // A tiled floor, a drain in the middle, a shower head at the back, and a glass door at the front.
      let tiles = '';
      for (let x = 12; x < W - 4; x += 12) tiles += `M${x} 4V${H - 6}`;
      for (let y = 12; y < H - 6; y += 12) tiles += `M4 ${y}H${W - 4}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#eef4f6" stroke="#6b7079" stroke-width="1.5"/>` +
        `<path d="${tiles}" stroke="#c9dbe1" stroke-width=".8"/>` +
        `<circle cx="${W / 2}" cy="${H / 2}" r="3.2" fill="#ffffff" stroke="#6b7079" stroke-width=".9"/>` +
        `<path d="M${W / 2 - 1.8} ${H / 2}H${W / 2 + 1.8}M${W / 2} ${H / 2 - 1.8}V${H / 2 + 1.8}" stroke="#6b7079" stroke-width=".6"/>` +
        `<circle cx="${W / 2}" cy="9" r="4.5" fill="#c9ccd1" stroke="#6b7079" stroke-width=".9"/>` +
        `<path d="M${W / 2} 2V5" stroke="#6b7079" stroke-width="1.6" stroke-linecap="round"/>` +
        `<path d="M3 ${H - 3}H${W - 3}" stroke="#8fb9c6" stroke-width="2.4" stroke-linecap="round"/></svg>`;
    }
    if (type === 'laundry') {
      // White machines with controls along the back and a round door. Stacked shows the dryer on top.
      const n = opts.style === 'stacked' ? 1 : 2, mw = W / n;
      let s = '';
      for (let k = 0; k < n; k++) {
        const x = k * mw, cx = x + mw / 2, cy = H * 0.58, r = Math.min(mw, H) * 0.28;
        s += `<rect x="${x + 1}" y="1" width="${mw - 2}" height="${H - 2}" rx="3" fill="#ffffff" stroke="#6b7079" stroke-width="1.3"/>` +
          `<path d="M${x + 2} 10H${x + mw - 2}" stroke="#6b7079" stroke-width=".9"/>` +
          `<circle cx="${x + 8}" cy="5.5" r="2.2" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".7"/>` +
          `<rect x="${x + mw - 18}" y="4" width="10" height="3" rx="1" fill="#c9ccd1"/>` +
          `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#eef1f4" stroke="#6b7079" stroke-width="1.1"/>` +
          `<circle cx="${cx}" cy="${cy}" r="${r * 0.62}" fill="#cfe3ea" stroke="#6b7079" stroke-width=".8"/>`;
      }
      if (n === 1) s += `<path d="M${W / 2 - 6} ${H - 6}H${W / 2 + 6}" stroke="#6b7079" stroke-width="1.4" stroke-linecap="round"/>`;
      return open + s + '</svg>';
    }
    if (type === 'shelves') {
      // An open wood shelf with a vase and a small plant.
      const cy = H / 2, r = Math.min(7, H * 0.32);
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<path d="M4 ${H - 4}H${W - 4}" stroke="#cea475" stroke-width="1"/>`;
      if (W > 30) s += `<circle cx="${W > 60 ? W * 0.3 : W / 2}" cy="${cy}" r="${r * 0.75}" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".9"/>` +
        `<circle cx="${W > 60 ? W * 0.3 : W / 2}" cy="${cy}" r="${r * 0.3}" fill="#ffffff" stroke="#5f7f8a" stroke-width=".6"/>`;
      if (W > 60) s += plantArt(W - 8 - r, cy, r);
      return open + s + '</svg>';
    }
    if (type === 'house-plant') {
      // The leaves of the garden planter without the pot, with a second, darker layer behind for fullness.
      return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 48 48"><g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
        `<g transform="rotate(26 24 24) translate(24 24) scale(1.25) translate(-24 -24)" opacity=".9">${HOUSE_LEAVES.replace(/#F1F0E6|#D3E6B0/g, '#b7d3a0')}</g>` +
        `<g transform="translate(24 24) scale(1.35) translate(-24 -24)">${HOUSE_LEAVES}</g></g></svg>`;
    }
    if (type === 'rock') {
      // A faceted boulder with a lit top, a shaded side, and a pebble beside it, drawn in a 48 x 36 box.
      return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 48 36" preserveAspectRatio="none">` +
        '<path d="M3 23L6 12L15 5L28 3L38 6L45 15L44 25L35 32L20 33L9 30Z" fill="#cfccc4" stroke="#6f6b62" stroke-width="1.3" stroke-linejoin="round"/>' +
        '<path d="M15 5L28 3L38 6L34 14L24 17L13 13Z" fill="#e6e4de" stroke="#6f6b62" stroke-width=".9" stroke-linejoin="round"/>' +
        '<path d="M34 14L45 15L44 25L35 32L31 22Z" fill="#b9b5ab" stroke="#6f6b62" stroke-width=".9" stroke-linejoin="round"/>' +
        '<path d="M24 17L31 22L35 32M13 13L6 12M24 17L20 33" fill="none" stroke="#8d897f" stroke-width=".8" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M3 31L5 28.5L9 28.5L10.5 31L8 33.5L4.5 33.5Z" fill="#d9d6cf" stroke="#6f6b62" stroke-width=".8" stroke-linejoin="round"/></svg>';
    }
    if (type === 'sofa') {
      // Arms and a back cushion around tufted seat cushions, with two throw pillows, as in the floor plan sketches.
      const st = opts.style || 'sofa', aw = 10, bk = 16, D = 36 / 12 * PX;
      const frame = 'fill="#e9dcc6" stroke="#8a7660" stroke-width="1.5"', cush = 'fill="#f8f1e5" stroke="#8a7660" stroke-width="1"';
      let s = '';
      const seat = (x, y, w, h) => {
        let t = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" ${cush}/>`;
        const n = Math.max(1, Math.round(h / 34));
        for (let k = 0; k < n; k++) for (const f of [0.33, 0.67]) {
          t += `<circle cx="${(x + w * f).toFixed(1)}" cy="${(y + h * (k + 0.5) / n).toFixed(1)}" r="1.1" fill="#8a7660"/>`;
        }
        return t;
      };
      const pillow = (x, y, a, f, e) => `<rect x="${x - 12}" y="${y - 12}" width="24" height="24" rx="6" fill="${f}" stroke="${e}" stroke-width=".9" transform="rotate(${a} ${x} ${y})"/>` +
        `<path d="M${x - 6} ${y}H${x + 6}" stroke="${e}" stroke-width=".7" stroke-linecap="round" transform="rotate(${a} ${x} ${y})"/>`;
      if (st === 'corner') {
        const cw = D;
        s += `<path d="M1 7Q1 1 7 1H${W - 7}Q${W - 1} 1 ${W - 1} 7V${D - 7}Q${W - 1} ${D - 1} ${W - 7} ${D - 1}H${cw}V${H - 7}Q${cw} ${H - 1} ${cw - 6} ${H - 1}H7Q1 ${H - 1} 1 ${H - 7}Z" ${frame}/>` +
          `<rect x="${aw}" y="3" width="${W - 2 * aw}" height="${bk - 3}" rx="5" ${cush}/>` +
          seat(aw + 1, bk + 2, cw - aw - 2, H - bk - 6);
        const n = 2, sw = (W - aw - cw - 2) / n;
        for (let k = 0; k < n; k++) s += seat(cw + 1 + k * sw, bk + 2, sw - 2, D - bk - 6);
        s += pillow(aw + 15, bk + 12, -14, '#F0CAB5', '#B96E52') + pillow(W - aw - 16, bk + 12, 12, '#DAE8C6', '#3E6E42');
        return open + s + '</svg>';
      }
      const n = st === 'single' ? 1 : st === 'loveseat' ? 2 : 3, sw = (W - 2 * aw - 2) / n;
      s += `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="7" ${frame}/>` +
        `<rect x="${aw}" y="3" width="${W - 2 * aw}" height="${bk - 3}" rx="5" ${cush}/>`;
      for (let k = 0; k < n; k++) s += seat(aw + 1 + k * sw, bk + 2, sw - 2, H - bk - 6);
      if (n > 1) s += pillow(aw + 15, bk + 12, -14, '#F0CAB5', '#B96E52') + pillow(W - aw - 16, bk + 12, 12, '#DAE8C6', '#3E6E42');
      else s += pillow(W / 2, bk + 12, 8, '#F0CAB5', '#B96E52');
      return open + s + '</svg>';
    }
    if (type === 'lounge-chair') {
      // A deep armchair in sage: a curved back, rolled arms with round fronts, a seat cushion, and a coral pillow.
      const aw = Math.min(13, W * 0.2), bk = Math.min(15, H * 0.22);
      return open +
        `<path d="M1 ${H - 6}V12Q1 1 12 1H${W - 12}Q${W - 1} 1 ${W - 1} 12V${H - 6}Q${W - 1} ${H - 1} ${W - aw / 2} ${H - 1}Q${W - aw} ${H - 1} ${W - aw} ${H - 6}V${H - 8}H${aw}V${H - 6}Q${aw} ${H - 1} ${aw / 2} ${H - 1}Q1 ${H - 1} 1 ${H - 6}Z" fill="#cfe2c8" stroke="#4f7a4a" stroke-width="1.5" stroke-linejoin="round"/>` +
        `<path d="M${aw} ${bk}Q${W / 2} ${bk - 7} ${W - aw} ${bk}" fill="none" stroke="#4f7a4a" stroke-width="1"/>` +
        `<path d="M${aw / 2} ${bk + 2}V${H - 8}M${W - aw / 2} ${bk + 2}V${H - 8}" stroke="#a9c7a0" stroke-width="1" stroke-linecap="round"/>` +
        `<rect x="${aw + 1}" y="${bk + 1}" width="${W - 2 * aw - 2}" height="${H - bk - 6}" rx="7" fill="#e6f0e1" stroke="#4f7a4a" stroke-width="1"/>` +
        `<rect x="${W / 2 - 10}" y="${bk - 2}" width="20" height="14" rx="5" fill="#F0CAB5" stroke="#B96E52" stroke-width=".9" transform="rotate(-6 ${W / 2} ${bk + 5})"/>` +
        `<path d="M${W / 2 - 5} ${bk + 5}H${W / 2 + 5}" stroke="#B96E52" stroke-width=".7" stroke-linecap="round" transform="rotate(-6 ${W / 2} ${bk + 5})"/></svg>`;
    }
    if (type === 'bath-mat' && (opts.shape === 'round' || opts.shape === 'oval')) {
      // The same soft mat as an ellipse: a stitched border, and ribs clipped to the mat.
      const cx = W / 2, cy = H / 2, id = `mat-clip-${++clipCount}`;
      let ribs = '';
      for (let x = 8; x < W - 6; x += 5) ribs += `M${x} 0V${H}`;
      return open + `<clipPath id="${id}"><ellipse cx="${cx}" cy="${cy}" rx="${Math.max(1, cx - 9)}" ry="${Math.max(1, cy - 9)}"/></clipPath>` +
        `<ellipse cx="${cx}" cy="${cy}" rx="${cx - 1}" ry="${cy - 1}" fill="#dceee6" stroke="#5d8a7a" stroke-width="1.3"/>` +
        `<ellipse cx="${cx}" cy="${cy}" rx="${Math.max(1, cx - 5)}" ry="${Math.max(1, cy - 5)}" fill="none" stroke="#8fb7a8" stroke-width=".9" stroke-dasharray="2.5 2"/>` +
        `<path d="${ribs}" stroke="#bcdccf" stroke-width="1.4" stroke-linecap="round" clip-path="url(#${id})"/></svg>`;
    }
    if (type === 'bath-mat') {
      // A soft mat with rounded corners, a stitched border, and ribs across it.
      let ribs = '';
      for (let x = 10; x < W - 8; x += 5) ribs += `M${x} 9V${H - 9}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="7" fill="#dceee6" stroke="#5d8a7a" stroke-width="1.3"/>` +
        `<rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="4" fill="none" stroke="#8fb7a8" stroke-width=".9" stroke-dasharray="2.5 2"/>` +
        `<path d="${ribs}" stroke="#bcdccf" stroke-width="1.4" stroke-linecap="round"/></svg>`;
    }
    if (type === 'rect-table' && SPACE === 'home' && (opts.shape === 'round' || opts.shape === 'oval')) {
      // A round or oval wood top with a soft grain ring, a tray with a vase, and a small stack of books.
      const cx = W / 2, cy = H / 2, oval = opts.shape === 'oval';
      const tx = oval ? W * 0.66 : cx + W * 0.12, ty = oval ? cy : cy - H * 0.08, bx = oval ? W * 0.3 : cx - W * 0.16, by = oval ? cy : cy + H * 0.14;
      return open + `<ellipse cx="${cx}" cy="${cy}" rx="${cx - 1}" ry="${cy - 1}" fill="#d9b48a" stroke="#7d5a3c" stroke-width="1.5"/>` +
        `<ellipse cx="${cx}" cy="${cy}" rx="${cx - 4}" ry="${cy - 4}" fill="none" stroke="#b88d62" stroke-width=".9"/>` +
        `<ellipse cx="${cx}" cy="${cy}" rx="${(cx - 4) * 0.62}" ry="${(cy - 4) * 0.62}" fill="none" stroke="#c49a6c" stroke-width=".8"/>` +
        `<rect x="${bx - 10}" y="${by - 8}" width="20" height="15" rx="1.5" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".9" transform="rotate(-8 ${bx} ${by})"/>` +
        `<rect x="${bx - 9}" y="${by - 6}" width="18" height="13" rx="1.5" fill="#f2b8a2" stroke="#b96e52" stroke-width=".9" transform="rotate(6 ${bx} ${by})"/>` +
        `<circle cx="${tx}" cy="${ty}" r="10" fill="#eceef1" stroke="#6b7079" stroke-width=".9"/>` +
        `<circle cx="${tx - 2}" cy="${ty}" r="4.5" fill="#ffffff" stroke="#6b7079" stroke-width=".8"/>` +
        `<circle cx="${tx + 4}" cy="${ty - 3}" r="2.5" fill="#f4d27a" stroke="#b98a2e" stroke-width=".7"/></svg>`;
    }
    if (type === 'rect-table' && SPACE === 'home') {
      // A coffee table with a solid wood top, a soft grain, a stack of books, and a small vase on a tray.
      const r = Math.min(10, Math.min(W, H) * 0.18);
      let grain = '';
      for (const f of [0.3, 0.52, 0.74]) grain += `M${r} ${H * f}Q${W * 0.35} ${H * f - 3} ${W * 0.6} ${H * f + 1}T${W - r} ${H * f - 1}`;
      const bx = W * 0.24, by = H / 2, tx = W * 0.7;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${r}" fill="#d9b48a" stroke="#7d5a3c" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="${Math.max(2, r - 3)}" fill="none" stroke="#b88d62" stroke-width=".9"/>` +
        `<path d="${grain}" fill="none" stroke="#c49a6c" stroke-width=".8" stroke-linecap="round"/>` +
        `<rect x="${bx - 10}" y="${by - 8}" width="20" height="15" rx="1.5" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".9" transform="rotate(-8 ${bx} ${by})"/>` +
        `<rect x="${bx - 9}" y="${by - 6}" width="18" height="13" rx="1.5" fill="#f2b8a2" stroke="#b96e52" stroke-width=".9" transform="rotate(6 ${bx} ${by})"/>` +
        `<rect x="${tx - 12}" y="${by - 8}" width="24" height="16" rx="4" fill="#eceef1" stroke="#6b7079" stroke-width=".9"/>` +
        `<circle cx="${tx - 4}" cy="${by}" r="4.5" fill="#ffffff" stroke="#6b7079" stroke-width=".8"/>` +
        `<circle cx="${tx + 6}" cy="${by - 1}" r="2.5" fill="#f4d27a" stroke="#b98a2e" stroke-width=".7"/></svg>`;
    }
    if (type === 'ottoman') {
      // A soft, tufted cushion in the sofa fabric.
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="8" fill="#e9dcc6" stroke="#8a7660" stroke-width="1.5"/>` +
        `<rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="6" fill="#f8f1e5" stroke="#8a7660" stroke-width="1"/>`;
      const cx = Math.max(1, Math.round(W / 24)), cy = Math.max(1, Math.round(H / 24));
      for (let i = 1; i <= cx; i++) for (let j = 1; j <= cy; j++) s += `<circle cx="${(W * i / (cx + 1)).toFixed(1)}" cy="${(H * j / (cy + 1)).toFixed(1)}" r="1.2" fill="#8a7660"/>`;
      return open + s + '</svg>';
    }
    if (type === 'rug' && (opts.shape === 'round' || opts.shape === 'oval')) {
      // An ellipse with a border and a field of small diamonds, clipped to the inner field.
      const b = Math.min(10, Math.min(W, H) / 6), cx = W / 2, cy = H / 2, id = `rug-clip-${++clipCount}`;
      let dia = '';
      for (let x = 12; x < W; x += 16) for (let y = 10; y < H; y += 14) dia += `M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z`;
      return open + `<clipPath id="${id}"><ellipse cx="${cx}" cy="${cy}" rx="${cx - b}" ry="${cy - b}"/></clipPath>` +
        `<ellipse cx="${cx}" cy="${cy}" rx="${cx - 1}" ry="${cy - 1}" fill="#f0cab5" stroke="#b96e52" stroke-width="1.2"/>` +
        `<ellipse cx="${cx}" cy="${cy}" rx="${cx - b}" ry="${cy - b}" fill="#fbf3ea" stroke="#b96e52" stroke-width=".9"/>` +
        `<path d="${dia}" fill="#f6dccd" stroke="#d99a7f" stroke-width=".7" clip-path="url(#${id})"/></svg>`;
    }
    if (type === 'rug') {
      // A border, a field of small diamonds, and fringe at the two short ends.
      const b = Math.min(10, Math.min(W, H) / 6);
      let fr = '', dia = '';
      for (let y = 4; y < H - 3; y += 3) fr += `M0.5 ${y}H3.5M${W - 3.5} ${y}H${W - 0.5}`;
      for (let x = b + 12; x < W - b - 6; x += 16) for (let y = b + 10; y < H - b - 6; y += 14) dia += `M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z`;
      return open + `<path d="${fr}" stroke="#b96e52" stroke-width=".8"/>` +
        `<rect x="3.5" y="1" width="${W - 7}" height="${H - 2}" rx="2" fill="#f0cab5" stroke="#b96e52" stroke-width="1.2"/>` +
        `<rect x="${b}" y="${b}" width="${W - 2 * b}" height="${H - 2 * b}" rx="1" fill="#fbf3ea" stroke="#b96e52" stroke-width=".9"/>` +
        `<path d="${dia}" fill="#f6dccd" stroke="#d99a7f" stroke-width=".7"/></svg>`;
    }
    if (type === 'fireplace') {
      // A stone surround at the back, a firebox with logs and a flame, and a hearth in front.
      const sh = H * 0.6, fw = W * 0.5, fx = (W - fw) / 2, cx = W / 2;
      return open + `<rect x="1" y="${sh - 2}" width="${W - 2}" height="${H - sh + 1}" rx="2" fill="#d6cdbb" stroke="#857b6a" stroke-width="1.2"/>` +
        `<rect x="1" y="1" width="${W - 2}" height="${sh}" rx="2" fill="#ece6da" stroke="#857b6a" stroke-width="1.5"/>` +
        `<path d="M1 6H${W - 1}" stroke="#a89d88" stroke-width="1"/>` +
        `<rect x="${fx}" y="9" width="${fw}" height="${sh - 9}" rx="2" fill="#5b4a3e" stroke="#3f332a" stroke-width="1"/>` +
        `<path d="M${cx - 10} ${sh - 5}L${cx + 8} ${sh - 10}M${cx - 8} ${sh - 10}L${cx + 10} ${sh - 5}" stroke="#a8765a" stroke-width="3.2" stroke-linecap="round"/>` +
        `<path d="M${cx} ${sh - 7}C${cx - 6} ${sh - 11} ${cx - 3} ${sh - 15} ${cx} ${sh - 19}C${cx + 1} ${sh - 15} ${cx + 6} ${sh - 12} ${cx} ${sh - 7}Z" fill="#f2b8a2" stroke="#e8664a" stroke-width=".9"/>` +
        `<path d="M${cx} ${sh - 8}C${cx - 2.5} ${sh - 10} ${cx - 1} ${sh - 12} ${cx} ${sh - 14}C${cx + 1} ${sh - 12} ${cx + 2.5} ${sh - 10} ${cx} ${sh - 8}Z" fill="#f4d27a"/></svg>`;
    }
    if (type === 'tv') {
      // A thin dark screen with a soft glare line along its face. The face is the bottom edge.
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#3b3f45" stroke="#1f2226" stroke-width="1.2"/>` +
        `<path d="M4 ${H - 2.5}H${W - 4}" stroke="#8a929b" stroke-width="1" stroke-linecap="round"/></svg>`;
    }
    if (type === 'tv-console') {
      // A wood top with a thin TV along the back, a plant at one end, and a small box at the other.
      const tw = Math.min(W * 0.6, 55 / 12 * PX), cy = H / 2;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="2" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>` +
        `<ellipse cx="${W / 2}" cy="${cy + 2}" rx="${Math.min(14, tw / 4)}" ry="4" fill="#c3c8cd" stroke="#5b6068" stroke-width=".8"/>` +
        `<rect x="${(W - tw) / 2}" y="${cy - 4}" width="${tw}" height="4" rx="1.5" fill="#3b3f45"/>` +
        plantArt(12 + Math.min(8, H * 0.22), cy, Math.min(8, H * 0.22)) +
        `<rect x="${W - 22}" y="${cy - 4}" width="12" height="9" rx="1.5" fill="#cfe3ea" stroke="#5f7f8a" stroke-width=".8"/></svg>`;
    }
    if (type === 'bookshelf') {
      // A wood case with rows of books in mixed colors and heights, and a small plant.
      const tones = [['#f2b8a2', '#b96e52'], ['#cfe2d3', '#4d8f6a'], ['#cfe3ea', '#5f7f8a'], ['#fdf0c8', '#b98a2e'], ['#eceef1', '#6b7079']];
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="1" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>`;
      let x = 5, k = 0;
      const pr = Math.min(7, (H - 8) / 2.4), plantAt = W > 50 ? W - 9 - pr : -1;
      while (x < W - 6) {
        if (plantAt > 0 && x > plantAt - pr - 2) break;
        const bw = 3 + ((k * 0.618) % 1) * 3, bh = (H - 10) * (0.6 + ((k * 0.382) % 1) * 0.4), [f, e] = tones[(k * 2) % tones.length];
        s += `<rect x="${x.toFixed(1)}" y="5" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx=".8" fill="${f}" stroke="${e}" stroke-width=".7"/>`;
        x += bw + 0.6; k++;
      }
      if (plantAt > 0) s += plantArt(plantAt, H / 2, pr);
      return open + s + '</svg>';
    }
    if (type === 'bed') {
      // A wood frame with a headboard, puffy pillows set a little askew, and a sage quilt.
      // The quilt drapes past the mattress edges, folds back in a soft curve, and has one corner turned down.
      const two = !(opts.style === 'twin' || opts.style === 'twin-xl'), mx = 4, my = 8, mw = W - 2 * mx;
      const n = two ? 2 : 1, gap = 5, pw = Math.min(52, (mw - 10 - gap * (n - 1)) / n), ph = 22;
      const puffy = (x, y, w, h) => `M${x + 5} ${y}Q${x + w / 2} ${y - 2.5} ${x + w - 5} ${y}Q${x + w} ${y} ${x + w} ${y + 5}` +
        `Q${x + w + 2} ${y + h / 2} ${x + w} ${y + h - 5}Q${x + w} ${y + h} ${x + w - 5} ${y + h}Q${x + w / 2} ${y + h + 2.5} ${x + 5} ${y + h}` +
        `Q${x} ${y + h} ${x} ${y + h - 5}Q${x - 2} ${y + h / 2} ${x} ${y + 5}Q${x} ${y} ${x + 5} ${y}Z`;
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="1" y="1" width="${W - 2}" height="7" rx="2" fill="#cea475" stroke="#886649" stroke-width="1.2"/>` +
        `<rect x="${mx}" y="${my}" width="${mw}" height="${H - my - 4}" rx="5" fill="#fbf8f2" stroke="#b8ad9c" stroke-width="1"/>`;
      const px0 = W / 2 - (n * pw + (n - 1) * gap) / 2;
      for (let k = 0; k < n; k++) {
        const x = px0 + k * (pw + gap), y = my + 5, a = n === 1 ? -3 : k ? 3 : -3, c = `${x + pw / 2} ${y + ph / 2}`;
        s += `<g transform="rotate(${a} ${c})"><path d="${puffy(x, y, pw, ph)}" fill="#ffffff" stroke="#9aa0a8" stroke-width="1"/>` +
          `<path d="M${x + pw * 0.3} ${y + ph * 0.55}Q${x + pw / 2} ${y + ph * 0.4} ${x + pw * 0.7} ${y + ph * 0.55}" fill="none" stroke="#d5d9de" stroke-width="1" stroke-linecap="round"/></g>`;
      }
      // The quilt starts below the pillows. Its fold has a wavy top edge and a soft lower edge.
      const by = my + ph + 12, fb = 13, L = 2, R = W - 2, Bt = H - 3;
      s += `<path d="M${L} ${by + 2}Q${W * 0.3} ${by - 2} ${W * 0.55} ${by + 1}T${R} ${by}V${Bt - 3}Q${R} ${Bt} ${R - 3} ${Bt}H${L + 3}Q${L} ${Bt} ${L} ${Bt - 3}Z" fill="#cfe2d3" stroke="#4d8f6a" stroke-width="1.1"/>` +
        `<path d="M${L} ${by + 2}Q${W * 0.3} ${by - 2} ${W * 0.55} ${by + 1}T${R} ${by}V${by + fb}Q${W * 0.6} ${by + fb + 3} ${W * 0.35} ${by + fb}T${L} ${by + fb + 1}Z" fill="#b7d3bf" stroke="#4d8f6a" stroke-width="1.1"/>`;
      // A corner turned down at the top right, showing the lighter underside.
      const cs = Math.min(16, mw * 0.22);
      s += `<path d="M${R - cs} ${by + fb + 0.5}L${R} ${by + fb}L${R} ${by + fb + cs}Z" fill="#fbf8f2" stroke="none"/>` +
        `<path d="M${R - cs} ${by + fb + 0.5}Q${R - cs * 0.35} ${by + fb + cs * 0.35} ${R} ${by + fb + cs}L${R - cs * 0.15} ${by + fb + cs * 0.85}Q${R - cs * 0.75} ${by + fb + cs * 0.75} ${R - cs} ${by + fb + 0.5}Z" fill="#e3efe5" stroke="#4d8f6a" stroke-width=".9"/>`;
      // A few soft wrinkles.
      const wr = [[0.25, 0.55, 0.18], [0.6, 0.72, 0.2], [0.35, 0.86, 0.15]];
      for (const [fx, fy, fl] of wr) {
        const x = W * fx, y = by + fb + (Bt - by - fb) * fy, l = mw * fl;
        if (y < Bt - 6) s += `<path d="M${x} ${y}Q${x + l / 2} ${y - 3} ${x + l} ${y + 1}" fill="none" stroke="#8fbf9f" stroke-width=".9" stroke-linecap="round"/>`;
      }
      return open + s + '</svg>';
    }
    if (type === 'crib') {
      // Slatted rails around a fitted sheet. No pillows or blankets, as for safe sleep.
      let slats = '';
      for (let x = 8; x < W - 6; x += 6) slats += `M${x} 2.5V6.5M${x} ${H - 6.5}V${H - 2.5}`;
      for (let y = 8; y < H - 6; y += 6) slats += `M2.5 ${y}H6.5M${W - 6.5} ${y}H${W - 2.5}`;
      let dots = '';
      for (let k = 0; k < Math.round(W * H / 220); k++) {
        const x = 12 + ((k * 0.7548777 + 0.4) % 1) * (W - 24), y = 12 + ((k * 0.5698403 + 0.2) % 1) * (H - 24);
        dots += `M${x.toFixed(1)} ${y.toFixed(1)}h.01`;
      }
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#fcefd7" stroke="#886649" stroke-width="1.5"/>` +
        `<path d="${slats}" stroke="#b28964" stroke-width="1.1" stroke-linecap="round"/>` +
        `<rect x="8" y="8" width="${W - 16}" height="${H - 16}" rx="3" fill="#cfe3ea" stroke="#5f7f8a" stroke-width="1"/>` +
        `<path d="${dots}" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>` + teddyArt(W * 0.6, H * 0.68) + '</svg>';
    }
    if (type === 'nightstand' || type === 'dresser') {
      // A wood top with a darker front edge. A nightstand holds a lamp and a book. A dresser holds a plant and a tray.
      const m = Math.min(W, H);
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 11}" rx="2" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>`;
      if (type === 'nightstand') {
        // The lamp shade fits the top, but never grows wider than 12 in.
        const r = Math.min(m * 0.24, 12), cx = W * 0.4, cy = (H - 7) / 2 + 1;
        s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fdf0c8" stroke="#b98a2e" stroke-width="1"/>` +
          `<circle cx="${cx}" cy="${cy}" r="${r * 0.35}" fill="#f4d27a" stroke="#b98a2e" stroke-width=".8"/>` +
          `<rect x="${W * 0.66}" y="${cy - 5}" width="8" height="11" rx="1" fill="#f2b8a2" stroke="#b96e52" stroke-width=".8" transform="rotate(12 ${W * 0.66 + 4} ${cy})"/>`;
      } else {
        const cy = (H - 7) / 2 + 1;
        s += plantArt(W * 0.22, cy, Math.min(11, m * 0.3)) +
          `<rect x="${W * 0.62}" y="${cy - 6}" width="${Math.min(30, W * 0.22)}" height="12" rx="3" fill="#eceef1" stroke="#6b7079" stroke-width=".9"/>` +
          `<circle cx="${W * 0.62 + 7}" cy="${cy}" r="2.5" fill="#f4d27a" stroke="#b98a2e" stroke-width=".7"/>`;
      }
      return open + s + '</svg>';
    }
    if (type === 'closet') {
      // A rod down the middle with clothes on hangers, in a mix of colors.
      const tones = [['#cfe2d3', '#4d8f6a'], ['#f2b8a2', '#b96e52'], ['#cfe3ea', '#5f7f8a'], ['#fdf0c8', '#b98a2e'], ['#eceef1', '#6b7079']];
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#f3e6cf" stroke="#886649" stroke-width="1.5"/>`;
      let k = 0;
      for (let x = 9; x < W - 8; x += 7, k++) {
        const [f, e] = tones[(k * 3) % tones.length];
        s += `<rect x="${x - 2.5}" y="7" width="5" height="${H - 14}" rx="2.5" fill="${f}" stroke="${e}" stroke-width=".8"/>`;
      }
      s += `<path d="M4 ${H / 2}H${W - 4}" stroke="#6b7079" stroke-width="1.6" stroke-linecap="round"/>`;
      return open + s + '</svg>';
    }
    if (type === 'wardrobe') {
      // A wood cabinet with two doors at the front and a hanger as a marker.
      // The hanger fits the box, but never grows wider than about 12 in.
      const k = Math.min(H * 0.55 / 13, W * 0.5 / 22, 1.1);
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="4" y="4" width="${W - 8}" height="${H - 10}" rx="1" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>` +
        `<path d="M${W / 2} ${H - 6}V${H - 1}" stroke="#886649" stroke-width="1"/>` +
        `<g transform="translate(${W / 2} ${(H - 6) / 2 + 2 + k}) scale(${k.toFixed(3)})" fill="none" stroke="#6b7079" stroke-width="${(1.4 / k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">` +
        '<path d="M-2 -7.5a2 2 0 1 1 2 2V-4"/><path d="M0 -4L-11 3.5H11Z"/></g></svg>';
    }
    if (type === 'desk') {
      // A chair at the front, tucked under a wood top with a laptop and a mug.
      const top = Math.max(PX, H - CHAIR_OUT);
      return open + chairArt(W / 2, top + CHAIR_OUT - CHAIR_D / 2, 90) +
        `<rect x="1" y="1" width="${W - 2}" height="${top - 2}" rx="3" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="5" y="5" width="${W - 10}" height="${top - 10}" rx="2" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>` +
        `<rect x="${W / 2 - 14}" y="${top / 2 - 10}" width="28" height="19" rx="2" fill="#dfe2e5" stroke="#5b6068" stroke-width="1"/>` +
        `<rect x="${W / 2 - 11}" y="${top / 2 - 7}" width="22" height="9" rx="1" fill="#c3c8cd"/>` +
        `<circle cx="${W - 16}" cy="${top / 2}" r="4.5" fill="#f2b8a2" stroke="#b96e52" stroke-width=".9"/>` +
        `<circle cx="${W - 16}" cy="${top / 2}" r="2.2" fill="#a8765a"/></svg>`;
    }
    if (type === 'dining-set') {
      // Chairs first, tucked under the table, then the table top with a plate at each seat and flowers in the middle.
      const st = opts.style || 'six-seat', round = st.startsWith('round');
      let chairs = '', plates = '', table;
      if (round) {
        const r = (st === 'round-six' ? 48 : 36) / 24 * PX, c = W / 2;
        const angles = st === 'round-six' ? [30, 90, 150, 210, 270, 330] : [45, 135, 225, 315];
        for (const a of angles) {
          const t = a * Math.PI / 180, d = r + CHAIR_OUT - CHAIR_D / 2;
          chairs += chairArt(c + Math.cos(t) * d, c + Math.sin(t) * d, a);
          plates += plateArt(c + Math.cos(t) * (r - 10), c + Math.sin(t) * (r - 10));
        }
        table = `<circle cx="${c}" cy="${c}" r="${r}" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
          `<circle cx="${c}" cy="${c}" r="${r - 5}" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>`;
        return open + chairs + table + plates + flowerArt(c, c) + '</svg>';
      }
      if (st === 'bistro') {
        // A small square table with a chair at each side.
        const x0 = CHAIR_OUT, x1 = W - CHAIR_OUT;
        chairs = chairArt(CHAIR_D / 2, H / 2, 180) + chairArt(W - CHAIR_D / 2, H / 2, 0);
        table = `<rect x="${x0}" y="1" width="${x1 - x0}" height="${H - 2}" rx="4" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
          `<rect x="${x0 + 5}" y="6" width="${x1 - x0 - 10}" height="${H - 12}" rx="2" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>`;
        return open + chairs + table + plateArt(x0 + 11, H / 2) + plateArt(x1 - 11, H / 2) + '</svg>';
      }
      const oval = st.startsWith('oval');
      const ends = st === 'eight-seat' || st === 'oval-eight' ? CHAIR_OUT : 0, x0 = ends + 1, x1 = W - ends - 1, y0 = CHAIR_OUT, y1 = H - CHAIR_OUT;
      const per = st === 'four-seat' ? 2 : 3, span = x1 - x0, rx = oval ? (y1 - y0) / 2 : 4;
      for (let k = 0; k < per; k++) {
        const x = x0 + span * (k + 0.5) / per;
        chairs += chairArt(x, y0 - CHAIR_OUT + CHAIR_D / 2, 270) + chairArt(x, y1 + CHAIR_OUT - CHAIR_D / 2, 90);
        plates += plateArt(x, y0 + 11) + plateArt(x, y1 - 11);
      }
      if (ends) {
        chairs += chairArt(CHAIR_D / 2, H / 2, 180) + chairArt(W - CHAIR_D / 2, H / 2, 0);
        plates += plateArt(x0 + 11, H / 2) + plateArt(x1 - 11, H / 2);
      }
      table = `<rect x="${x0}" y="${y0}" width="${span}" height="${y1 - y0}" rx="${rx}" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<rect x="${x0 + 5}" y="${y0 + 5}" width="${span - 10}" height="${y1 - y0 - 10}" rx="${oval ? rx - 5 : 2}" fill="#fcefd7" stroke="#886649" stroke-width=".9"/>`;
      return open + chairs + table + plates + flowerArt(W / 2, H / 2) + '</svg>';
    }
    if (type === 'sink') {
      // A steel rim with one or two bowls, a drain in each, and a faucet at the back.
      const two = opts.style === 'double', gap = 3, bw = two ? (W - 8 - gap) / 2 : W - 8;
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#e3e7ea" stroke="#6b7079" stroke-width="1.5"/>`;
      for (let k = 0; k < (two ? 2 : 1); k++) {
        const x = 4 + k * (bw + gap);
        s += `<rect x="${x}" y="9" width="${bw}" height="${H - 13}" rx="5" fill="#c9d6dc" stroke="#6b7079" stroke-width="1"/>` +
          `<circle cx="${x + bw / 2}" cy="${9 + (H - 13) / 2}" r="2.2" fill="#eef2f4" stroke="#6b7079" stroke-width=".8"/>`;
      }
      s += `<circle cx="${W / 2}" cy="5" r="2.5" fill="#c9ccd1" stroke="#6b7079" stroke-width=".9"/>` +
        `<path d="M${W / 2} 6.5V13" stroke="#6b7079" stroke-width="1.6" stroke-linecap="round"/>`;
      return open + s + '</svg>';
    }
    if (type === 'range') {
      // A cooktop with burner grates, and a row of knobs along the front.
      const six = opts.style === '36', cols = six ? 3 : 2, top = H - 9;
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#dfe2e5" stroke="#5b6068" stroke-width="1.5"/>` +
        `<path d="M2 ${top}H${W - 2}" stroke="#5b6068" stroke-width="1"/>`;
      for (let c = 0; c < cols; c++) for (let r = 0; r < 2; r++) {
        const cx = W * (c + 0.5) / cols, cy = 4 + (top - 4) * (r + 0.5) / 2, rr = Math.min(W / cols, (top - 4) / 2) / 2 - 3;
        s += `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="#c3c8cd" stroke="#5b6068" stroke-width="1.1"/>` +
          `<circle cx="${cx}" cy="${cy}" r="${rr * 0.45}" fill="#e5e8ea" stroke="#5b6068" stroke-width=".8"/>`;
      }
      const knobs = cols * 2;
      for (let k = 0; k < knobs; k++) s += `<circle cx="${W * (k + 0.5) / knobs}" cy="${top + 4.5}" r="2" fill="#ffffff" stroke="#5b6068" stroke-width=".8"/>`;
      return open + s + '</svg>';
    }
    if (type === 'fridge') {
      // A box with the doors along the front edge. The French door style splits the front in two.
      const french = opts.style === '36', fy = H - 8;
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#eef1f4" stroke="#5f7f8a" stroke-width="1.5"/>` +
        `<rect x="5" y="5" width="${W - 10}" height="${fy - 9}" rx="2" fill="#dde6ea" stroke="#8aa3ab" stroke-width=".8"/>` +
        `<path d="M2 ${fy}H${W - 2}" stroke="#5f7f8a" stroke-width="1"/>`;
      s += french
        ? `<path d="M${W / 2} ${fy}V${H - 2}" stroke="#5f7f8a" stroke-width="1"/>` +
          `<path d="M${W / 2 - 4} ${fy + 3}V${H - 3}M${W / 2 + 4} ${fy + 3}V${H - 3}" stroke="#5f7f8a" stroke-width="1.6" stroke-linecap="round"/>`
        : `<path d="M${W - 8} ${fy + 3}V${H - 3}" stroke="#5f7f8a" stroke-width="1.6" stroke-linecap="round"/>`;
      return open + s + '</svg>';
    }
    if (type === 'dishwasher') {
      // It sits under the counter, so a dashed outline shows where it is, with the handle at the front.
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e3e7ea" fill-opacity=".85" stroke="#6b7079" stroke-width="1.2" stroke-dasharray="4 3"/>` +
        `<path d="M8 ${H - 5}H${W - 8}" stroke="#6b7079" stroke-width="1.8" stroke-linecap="round"/>` +
        `<path d="M8 8l${W - 16} ${H - 20}M${W - 8} 8l-${W - 16} ${H - 20}" stroke="#b5bcc2" stroke-width=".8"/></svg>`;
    }
    if (type === 'piano') {
      // The keys face the bench at the front. A grand piano has a curved body, an upright piano is a cabinet at the wall.
      const up = opts.style === 'upright', bh = 28, body = H - bh - 4, kb = body - 12; // The bench sits 2 in from the keys.
      let s;
      if (up) {
        s = `<rect x="1" y="1" width="${W - 2}" height="${kb}" rx="3" fill="#6a4b3a" stroke="#2e211b" stroke-width="1.5"/>` +
          `<path d="M5 ${kb * 0.35}H${W - 5}" stroke="#8a6650" stroke-width="1.2"/>`;
      } else {
        s = `<path d="M1 ${body}V${body * 0.22}C1 4 ${W * 0.18} 1 ${W * 0.36} 1C${W * 0.52} 1 ${W * 0.58} ${body * 0.18} ${W * 0.64} ${body * 0.38}` +
          `C${W * 0.7} ${body * 0.56} ${W - 1} ${body * 0.58} ${W - 1} ${body * 0.72}V${body}Z" fill="#2f2a27" stroke="#171311" stroke-width="1.5"/>` +
          `<path d="M${W * 0.12} ${kb - 6}L${W * 0.3} ${body * 0.2}" stroke="#5a524d" stroke-width="1.2" stroke-linecap="round"/>` +
          `<rect x="${W * 0.28}" y="${kb - 9}" width="${W * 0.44}" height="4" rx="1" fill="#4a433f"/>`;
      }
      // The keyboard: white keys with black keys in groups of two and three.
      s += `<rect x="3" y="${kb}" width="${W - 6}" height="12" rx="1.5" fill="#fbfaf6" stroke="#171311" stroke-width="1"/>`;
      const n = Math.floor((W - 6) / 4);
      for (let i = 1; i < n; i++) if ([1, 2, 4, 5, 6].includes(i % 7)) s += `<rect x="${3 + i * 4 - 1.2}" y="${kb}" width="2.4" height="7" fill="#171311"/>`;
      // The bench, padded, in front of the keys.
      const bw = Math.min(W * 0.62, 72);
      s += `<rect x="${(W - bw) / 2}" y="${H - bh - 1}" width="${bw}" height="${bh}" rx="4" fill="#3f3633" stroke="#171311" stroke-width="1.2"/>` +
        `<rect x="${(W - bw) / 2 + 4}" y="${H - bh + 3}" width="${bw - 8}" height="${bh - 8}" rx="3" fill="#6b5d55"/>`;
      return open + s + '</svg>';
    }
    if (type === 'chaise') {
      // A long seat with a back along one side and a rolled arm at the head, a pillow, and buttons.
      const ax = Math.min(18, W * 0.14), bk = Math.min(12, H * 0.22);
      let tufts = '';
      for (let x = ax + 16; x < W - 10; x += 22) tufts += `<circle cx="${x}" cy="${(bk + H) / 2}" r="1.2" fill="#8a7660"/>`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${Math.min(14, H / 3)}" fill="#e9dcc6" stroke="#8a7660" stroke-width="1.5"/>` +
        `<rect x="${ax - 2}" y="2" width="${W * 0.62}" height="${bk}" rx="${bk / 2}" fill="#dccbad" stroke="#8a7660" stroke-width="1"/>` +
        `<rect x="2" y="2" width="${ax}" height="${H - 4}" rx="${ax / 2}" fill="#dccbad" stroke="#8a7660" stroke-width="1"/>` +
        `<rect x="${ax + 3}" y="${bk + 3}" width="${W - ax - 8}" height="${H - bk - 7}" rx="6" fill="#f8f1e5" stroke="#8a7660" stroke-width="1"/>` + tufts +
        `<rect x="${ax + 5}" y="${bk + 5}" width="22" height="${Math.min(22, H - bk - 12)}" rx="6" fill="#f2b8a2" stroke="#b96e52" stroke-width="1" transform="rotate(-10 ${ax + 16} ${(bk + H) / 2})"/></svg>`;
    }
    if (type === 'treadmill') {
      // A belt with slats between two side rails, and the console with its screen at the front.
      let slats = '';
      for (let y = 36; y < H - 10; y += 8) slats += `M14 ${y}H${W - 14}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="6" fill="#d5d9de" stroke="#6b7079" stroke-width="1.5"/>` +
        `<rect x="12" y="30" width="${W - 24}" height="${H - 38}" rx="3" fill="#3f4448" stroke="#2b2f33" stroke-width="1"/>` +
        `<path d="${slats}" stroke="#575d62" stroke-width="1"/>` +
        `<rect x="3" y="20" width="6" height="${H * 0.5}" rx="3" fill="#eceef1" stroke="#6b7079" stroke-width=".9"/>` +
        `<rect x="${W - 9}" y="20" width="6" height="${H * 0.5}" rx="3" fill="#eceef1" stroke="#6b7079" stroke-width=".9"/>` +
        `<rect x="6" y="4" width="${W - 12}" height="18" rx="5" fill="#eceef1" stroke="#6b7079" stroke-width="1"/>` +
        `<rect x="${W / 2 - 12}" y="8" width="24" height="10" rx="2" fill="#b7d3bf" stroke="#2d6b4f" stroke-width=".8"/></svg>`;
    }
    if (type === 'exercise-bike') {
      // Two feet on the floor, the frame between them, a flywheel and handlebars at the front, and the seat at the back.
      const c = W / 2;
      return open + `<rect x="1" y="4" width="${W - 2}" height="7" rx="3.5" fill="#6b7079"/>` +
        `<rect x="1" y="${H - 11}" width="${W - 2}" height="7" rx="3.5" fill="#6b7079"/>` +
        `<rect x="${c - 4}" y="8" width="8" height="${H - 16}" rx="3" fill="#c9ccd1" stroke="#6b7079" stroke-width="1"/>` +
        `<ellipse cx="${c}" cy="${H * 0.3}" rx="7" ry="17" fill="#d5d9de" stroke="#6b7079" stroke-width="1.2"/>` +
        `<path d="M5 ${H * 0.2}Q${c} ${H * 0.1} ${W - 5} ${H * 0.2}" fill="none" stroke="#3f4448" stroke-width="3.5" stroke-linecap="round"/>` +
        `<rect x="1" y="${H * 0.47}" width="9" height="5" rx="2" fill="#3f4448"/><rect x="${W - 10}" y="${H * 0.5}" width="9" height="5" rx="2" fill="#3f4448"/>` +
        `<path d="M${c - 9} ${H * 0.64}Q${c} ${H * 0.6} ${c + 9} ${H * 0.64}L${c + 4} ${H * 0.78}Q${c} ${H * 0.8} ${c - 4} ${H * 0.78}Z" fill="#3f4448" stroke="#2b2f33" stroke-width="1"/></svg>`;
    }
    if (type === 'yoga-mat') {
      // A soft mat with a fine texture, rolled up a little at the top end.
      let lines = '';
      for (let y = 22; y < H - 6; y += 10) lines += `M6 ${y}H${W - 6}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#ddd2ec" stroke="#7a6a9a" stroke-width="1.3"/>` +
        `<path d="${lines}" stroke="#cbbfe0" stroke-width=".8"/>` +
        `<rect x="1" y="1" width="${W - 2}" height="12" rx="6" fill="#c7b8e0" stroke="#7a6a9a" stroke-width="1.1"/>` +
        `<path d="M4 7H${W - 4}" stroke="#a796c4" stroke-width=".8"/></svg>`;
    }
    if (type === 'dog-bed') {
      // A bolster on three sides, a cushion that opens at the front, and a bone toy.
      const r = Math.min(W, H) * 0.3, b = Math.min(10, Math.min(W, H) * 0.18);
      const bx = W * 0.68, by = H * 0.62;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${r}" fill="#d9b48a" stroke="#7d5a3c" stroke-width="1.5"/>` +
        `<rect x="${b}" y="${b}" width="${W - 2 * b}" height="${H - b - 3}" rx="${Math.max(3, r - b)}" fill="#f3e3cc" stroke="#7d5a3c" stroke-width="1"/>` +
        `<g transform="rotate(-25 ${bx} ${by})"><rect x="${bx - 6}" y="${by - 1.6}" width="12" height="3.2" fill="#ffffff" stroke="#8a8f96" stroke-width=".7"/>` +
        `<circle cx="${bx - 6}" cy="${by - 2}" r="2.2" fill="#ffffff" stroke="#8a8f96" stroke-width=".7"/><circle cx="${bx - 6}" cy="${by + 2}" r="2.2" fill="#ffffff" stroke="#8a8f96" stroke-width=".7"/>` +
        `<circle cx="${bx + 6}" cy="${by - 2}" r="2.2" fill="#ffffff" stroke="#8a8f96" stroke-width=".7"/><circle cx="${bx + 6}" cy="${by + 2}" r="2.2" fill="#ffffff" stroke="#8a8f96" stroke-width=".7"/>` +
        `<rect x="${bx - 6}" y="${by - 1}" width="12" height="2" fill="#ffffff"/></g></svg>`;
    }
    if (type === 'cat-bed') {
      // A round bed with a soft rim, and a cat curled up asleep in it.
      const c = W / 2, k = W / 36, f = 'fill="#b9b3ad" stroke="#6f6863" stroke-width=".9"';
      return open + `<circle cx="${c}" cy="${c}" r="${c - 1}" fill="#f0cab5" stroke="#b96e52" stroke-width="1.4"/>` +
        `<circle cx="${c}" cy="${c}" r="${c - 6}" fill="#fbf3ea" stroke="#b96e52" stroke-width=".9"/>` +
        `<g transform="translate(${c} ${c}) scale(${k})">` +
        `<path d="M-8 6C-4 11 6 10 8 4" fill="none" stroke="#6f6863" stroke-width="3.4" stroke-linecap="round"/>` +
        `<path d="M-8 6C-4 11 6 10 8 4" fill="none" stroke="#b9b3ad" stroke-width="2" stroke-linecap="round"/>` +
        `<ellipse cx="0" cy="0" rx="9" ry="7.5" ${f}/>` +
        `<path d="M-9 -9L-8 -14L-4.5 -10.5Z" ${f}/><path d="M-2.5 -10.5L0 -14.5L1 -9.5Z" ${f}/>` +
        `<circle cx="-4" cy="-6" r="5" ${f}/>` +
        `<path d="M-6.5 -6Q-5.5 -5 -4.5 -6M-3.5 -6Q-2.5 -5 -1.5 -6" fill="none" stroke="#4d4743" stroke-width=".6" stroke-linecap="round"/></g></svg>`;
    }
    if (type === 'litter-box') {
      // A box with a rim, litter inside, and a scoop resting on the side.
      let dots = '';
      for (let i = 0; i < 18; i++) dots += `<circle cx="${(7 + ((i * 0.618) % 1) * (W - 14)).toFixed(1)}" cy="${(7 + ((i * 0.754) % 1) * (H - 14)).toFixed(1)}" r=".9" fill="#c9b48e"/>`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#c9d6dc" stroke="#5f7f8a" stroke-width="1.4"/>` +
        `<rect x="5" y="5" width="${W - 10}" height="${H - 10}" rx="2.5" fill="#efe3c8" stroke="#5f7f8a" stroke-width=".8"/>` + dots +
        `<g transform="rotate(-20 ${W * 0.7} ${H * 0.45})"><rect x="${W * 0.7 - 5}" y="${H * 0.45 - 4}" width="10" height="8" rx="1.5" fill="#f2b8a2" stroke="#b96e52" stroke-width=".8"/>` +
        `<rect x="${W * 0.7 + 4}" y="${H * 0.45 - 1}" width="9" height="2.4" rx="1.2" fill="#f2b8a2" stroke="#b96e52" stroke-width=".8"/></g></svg>`;
    }
    if (type === 'bench') {
      // Wooden slats along the length, with a leg block at each end.
      const slats = [0.3, 0.5, 0.7].map(f => `M8 ${H * f}H${W - 8}`).join('');
      const legs = [3, W - 9].map(x => `<rect x="${x}" y="4" width="6" height="${H - 8}" rx="1.5" fill="#cea475" stroke="#886649" stroke-width=".8"/>`).join('');
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#e7cca0" stroke="#886649" stroke-width="1.5"/>` +
        `<path d="${slats}" stroke="#b28964" stroke-width="1.2" stroke-linecap="round"/>${legs}</svg>`;
    }
    if (type === 'hedge') {
      // Shrubs repeat along the length, about one per depth of hedge. The outline stays the same,
      // and each shrub gets its own random leaf lines.
      const n = Math.max(1, Math.round(W / H)), cw = W / n;
      let shrubs = '';
      for (let i = 0; i < n; i++) {
        shrubs += `<g transform="translate(${i * cw} 0) scale(${cw / 48} ${H / 48})" fill="${i % 2 ? '#cfe3d3' : '#b7d3bf'}">${SHRUB}${shrubLines(i)}</g>`;
      }
      const r = Math.min(9, H / 4);
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${r}" fill="#b7d3bf" stroke="#2d6b4f" stroke-width="1.4"/>${shrubs}</svg>`;
    }
    if (type === 'patio' && opts.surface === 'wood') {
      // Boards about 7.5 in wide, with staggered end joints every 8 ft, from the Figma timber deck.
      const rows = Math.max(2, Math.round((H - 8) / 15)), rh = (H - 8) / rows, tones = ['#F3DCB0', '#E8C99A', '#E8D1AE'];
      let s = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#C99A64" stroke="#8B6747" stroke-width="1.5"/>`;
      for (let r = 0; r < rows; r++) {
        const y = 4 + r * rh;
        s += `<rect x="4" y="${y}" width="${W - 8}" height="${rh}" fill="${tones[r % 3]}" stroke="#8B6747" stroke-width=".8"/>`;
        for (let x = 4 + (2 + 2 * (r % 3)) * PX; x < W - 8; x += 8 * PX) s += `<path d="M${x} ${y + 0.5}V${y + rh - 0.5}" stroke="#8B6747" stroke-width=".9"/>`;
        s += `<path d="M12 ${y + rh * 0.55}H${Math.min(W - 12, 43)}" stroke="#C99A64" stroke-width=".7" stroke-linecap="round"/>`;
      }
      return open + s + '</svg>';
    }
    if (type === 'trellis') {
      let x = '';
      for (let a = 4; a + 6 <= W - 4; a += 6.3) x += `M${a.toFixed(1)} 2l6 ${H - 4}M${a.toFixed(1)} ${H - 2}l6 -${H - 4}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="1" fill="#F3DCB0" stroke="#8B6747"/>` +
        `<path d="${x}" stroke="#C99A64" stroke-linecap="round"/>` +
        `<rect x="1" y="1" width="4" height="${H - 2}" fill="#C99A64" stroke="#8B6747" stroke-width=".85"/>` +
        `<rect x="${W - 5}" y="1" width="4" height="${H - 2}" fill="#C99A64" stroke="#8B6747" stroke-width=".85"/></svg>`;
    }
    if (type === 'gate') {
      // Short fence stubs, two posts, and a dashed line for the swing of the gate.
      return open + `<rect x="1" y="3" width="26" height="6" rx="1" fill="#E8C99A" stroke="#8B6747" stroke-width="1.2"/>` +
        `<rect x="${W - 27}" y="3" width="26" height="6" rx="1" fill="#E8C99A" stroke="#8B6747" stroke-width="1.2"/>` +
        `<rect x="24" y="1" width="6" height="10" rx="1" fill="#C99A64" stroke="#8B6747"/>` +
        `<rect x="${W - 30}" y="1" width="6" height="10" rx="1" fill="#C99A64" stroke="#8B6747"/>` +
        `<path d="M33 6H${W - 33}" stroke="#A3927E" stroke-width=".9" stroke-dasharray="3 3" stroke-linecap="round"/></svg>`;
    }
    if (type === 'patio' && opts.surface === 'concrete') {
      // A control joint about every 5 ft, both ways.
      let j = '';
      for (let x = 5 * PX; x < W - 2; x += 5 * PX) j += `M${x} 2V${H - 2}`;
      for (let y = 5 * PX; y < H - 2; y += 5 * PX) j += `M2 ${y}H${W - 2}`;
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#e4e1da" stroke="#a39d8e" stroke-width="2"/>` +
        `<path d="${j}" stroke="#c2bdb2" stroke-width="1"/></svg>`;
    }
    if (type === 'patio') {
      const [fill, edge] = opts.surface === 'gravel' ? ['url(#gravel)', '#a8977a'] : ['url(#pv)', '#a88d68'];
      return open + `<defs>${PATTERNS}</defs>` +
        `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="${fill}" stroke="${edge}" stroke-width="2"/></svg>`;
    }
    if (type === 'greenhouse') {
      // One bay per 2.5 ft, matching the Figma greenhouse pieces.
      const n = Math.max(1, Math.round(wFt / 2.5)), bw = W / n;
      let bays = '';
      for (let i = 0; i < n; i++) {
        const x = i * bw;
        bays += `<rect x="${x + 4}" y="4" width="${bw - 8}" height="${H - 8}" rx="1" fill="none" stroke="#5A8A96" stroke-width=".9"/>`;
        for (const yy of [H * 0.25, H * 0.75]) {
          const gx = x + bw * 0.4, gy = yy;
          bays += `<path d="M${gx} ${gy + 4}l${bw * 0.22} -${bw * 0.22}M${gx + bw * 0.15} ${gy + 4}l${bw * 0.1} -${bw * 0.1}" stroke="#5A8A96" stroke-linecap="round"/>`;
        }
      }
      return open + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="2" fill="#c9e0e6" stroke="#5A8A96" stroke-width="1.5"/>` +
        `<path d="M2 ${H / 2}H${W - 2}" stroke="#5A8A96" stroke-width="1.4"/>${bays}</svg>`;
    }
    if (type === 'building' && opts.roof === 'flat') {
      // Flat roof seen from above: a low wall around the edge.
      const i = Math.min(8, Math.min(W, H) / 6);
      return open + `<rect x="1.25" y="1.25" width="${W - 2.5}" height="${H - 2.5}" fill="#d9d6cc" stroke="#5a4e3d" stroke-width="2.5"/>` +
        `<rect x="${i}" y="${i}" width="${W - 2 * i}" height="${H - 2 * i}" fill="#e6e3da" stroke="#a39d8e" stroke-width="1"/></svg>`;
    }
    if (type === 'building') {
      // Hip roof seen from above: four roof faces meet at a ridge on the long side.
      const a = Math.min(W, H) / 2, p = pts => pts.map(q => q.join(',')).join(' ');
      const faces = W >= H
        ? [[[0, 0], [W, 0], [W - a, a], [a, a]], [[0, H], [W, H], [W - a, a], [a, a]], [[0, 0], [a, a], [0, H]], [[W, 0], [W - a, a], [W, H]]]
        : [[[0, 0], [0, H], [a, H - a], [a, a]], [[W, 0], [W, H], [W - a, H - a], [W - a, a]], [[0, 0], [a, a], [W, 0]], [[0, H], [a, H - a], [W, H]]];
      const fills = ['#ddd3c0', '#cbbfa7', '#d4c9b3', '#c4b79e'];
      return open + faces.map((f, i) => `<polygon points="${p(f)}" fill="${fills[i]}" stroke="#6b5e4b" stroke-width="1"/>`).join('') +
        `<rect x="1.25" y="1.25" width="${W - 2.5}" height="${H - 2.5}" fill="none" stroke="#5a4e3d" stroke-width="2.5"/></svg>`;
    }
    // Fence: a rail with posts every 6 ft and at both ends.
    let posts = '';
    const step = 6 * PX, post = 10;
    for (let x = 0; x < W - post; x += step) posts += `<rect x="${x + 1}" y="1" width="${post}" height="${post}" rx="1.5" fill="#8b6a48"/>`;
    posts += `<rect x="${W - post - 1}" y="1" width="${post}" height="${post}" rx="1.5" fill="#8b6a48"/>`;
    return open + `<rect x="1" y="${H / 2 - 2.5}" width="${W - 2}" height="5" fill="#d9bf97" stroke="#8b6a48" stroke-width="1"/>${posts}</svg>`;
  }
  const dataUri = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  // A piece with a shallow option (a counter-depth fridge) uses the shallow depth when it is on.
  const styleSize = (def, style, shallow) => {
    const v = def.styles && def.styles[styleOf(def, style)];
    return v && v[2] ? [v[2], shallow && def.shallow ? def.shallow / 12 : v[3]] : null;
  };
  const fillsOf = def => (Array.isArray(def.fills) ? def.fills : Object.keys(FILLS));
  const fillFor = (def, f) => (fillsOf(def).includes(f) ? f : fillsOf(def)[0]);
  // Round planters keep a circle when resized.
  // Round planters and round rugs keep a circle when resized.
  const resizeMode = it => ((it.type === 'planter' && it.shape !== 'square') || ((it.type === 'rug' || it.type === 'bath-mat' || it.type === 'rect-table') && it.shape === 'round') ? 'uniform' : DEFS[it.type].resize);
  const styleOf = (def, style) => (def.styles && def.styles[style] ? style : def.styles && (def.firstStyle || Object.keys(def.styles)[0]));
  function hrefFor(type, w, h, opts = {}) {
    const def = DEFS[type], style = opts.style;
    if (def.kind === 'shape') return dataUri(shapeSvg(type));
    if (def.kind === 'custom') return dataUri(customSvg(type, w, h, opts));
    if (def.kind === 'bed') return dataUri(bedSvg(opts.fill, opts.raised, w, h));
    if (def.kind === 'planter') return dataUri(planterSvg(opts.shape, opts.fill, w, h));
    if (def.styles) return `pieces/${def.styles[styleOf(def, style)][1]}.svg?v=${ART_V}`;
    if (def.art) return `pieces/${def.art}.svg?v=${ART_V}`;
    return `pieces/${type}.svg?v=${ART_V}`;
  }

  // A rectangular bed at any size: the Figma frame and soil, with plants repeated every foot.
  // The raised style adds a timber frame, corner posts, and a shadow so it reads as taller.
  function bedSvg(fill, raised, wFt, hFt) {
    const art = fillArt(fill), W = wFt * PX, H = hFt * PX;
    const i = raised ? 8 : 5;
    let frame = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="${art.frame}" stroke="${art.edge}" stroke-width="1.5"/>`;
    if (raised) {
      const post = 10, seams = `M${i / 2} ${i}V${H - i}M${W - i / 2} ${i}V${H - i}M${i} ${i / 2}H${W - i}M${i} ${H - i / 2}H${W - i}`;
      frame =
        `<rect x="4" y="5" width="${W - 4}" height="${H - 5}" rx="3" fill="#5a4535" opacity=".22"/>` +
        `<rect x="1" y="1" width="${W - 4}" height="${H - 4}" rx="2" fill="#d4a670" stroke="#7d5c41" stroke-width="1.5"/>` +
        `<path d="${seams}" stroke="#a8825c" stroke-width=".8"/>` +
        [[1, 1], [W - 3 - post, 1], [1, H - 3 - post], [W - 3 - post, H - 3 - post]]
          .map(([x, y]) => `<rect x="${x}" y="${y}" width="${post}" height="${post}" rx="1.5" fill="#8b6a48" stroke="#5f4532" stroke-width=".8"/>`).join('');
    }
    const sw = W - 2 * i - (raised ? 3 : 0), sh = H - 2 * i - (raised ? 3 : 0);
    return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<defs><pattern id="t" x="${i - 5}" y="${i - 5}" width="48" height="48" patternUnits="userSpaceOnUse">${art.tile}</pattern>` +
      `<clipPath id="c"><rect x="${i}" y="${i}" width="${sw}" height="${sh}" rx="2"/></clipPath></defs>` + frame +
      `<rect x="${i}" y="${i}" width="${sw}" height="${sh}" rx="2" fill="${art.soil}" stroke="${raised ? '#7d5c41' : art.edge}" stroke-width=".8"/>` +
      `<rect x="${i}" y="${i}" width="${sw}" height="${sh}" fill="url(#t)" clip-path="url(#c)"/></svg>`;
  }

  // A planter: a stone rim around soil and plants.
  function planterSvg(shape, fill, wFt, hFt) {
    // The rim keeps one width at every size, like a real pot.
    const art = fillArt(fill), W = wFt * PX, H = hFt * PX, i = 5.5;
    const round = shape !== 'square';
    const outline = (o, extra) => round
      ? `<ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2 - o}" ry="${H / 2 - o}" ${extra}/>`
      : `<rect x="${o}" y="${o}" width="${W - 2 * o}" height="${H - 2 * o}" rx="${Math.max(2, 5 - o / 2)}" ${extra}/>`;
    return `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<defs><pattern id="t" x="${W / 2 - 24}" y="${H / 2 - 24}" width="48" height="48" patternUnits="userSpaceOnUse">${art.tile}</pattern>` +
      `<clipPath id="c">${outline(i, '')}</clipPath></defs>` +
      outline(1, 'fill="#ebcb98" stroke="#a57850" stroke-width="1.5"') +
      outline(i, `fill="${art.soil}" stroke="#a57850" stroke-width=".8"`) +
      `<rect width="${W}" height="${H}" fill="url(#t)" clip-path="url(#c)"/></svg>`;
  }

  // Older plans used one piece per variety. Map them to the merged pieces.
  const RENAMED = {
    'shade-tree': { type: 'tree' }, 'ornamental-tree': { type: 'tree' }, 'small-tree': { type: 'tree' },
    'leafy-bush': { type: 'bush', style: 'leafy' }, 'flowering-bush': { type: 'bush', style: 'flowering' },
    'compact-shrub': { type: 'bush', style: 'leafy' },
    'flowerbed': { type: 'bed', fill: 'flowers' }, 'mixed-flowerbed': { type: 'bed', fill: 'flowers' },
    'growing-bed': { type: 'bed', fill: 'vegetables' }, 'raised-growing-bed': { type: 'bed', fill: 'vegetables', raised: true },
    'short-hedge': { type: 'hedge' }, 'long-hedge': { type: 'hedge' },
    'round-planter': { type: 'planter', shape: 'round', fill: 'greenery' },
    'square-planter': { type: 'planter', shape: 'square', fill: 'greenery' },
    'flower-pot': { type: 'planter', shape: 'round', fill: 'flowers' },
    'garden-bench': { type: 'bench' }, 'long-bench': { type: 'bench' },
    'compost-bin': { type: 'bin', style: 'compost' }, 'wheelie-bin': { type: 'bin', style: 'wheelie' },
    'six-seat-dining-set': { type: 'dining-set', style: 'six-seat' }, 'picnic-dining-set': { type: 'dining-set', style: 'picnic' },
    'modular-sofa': { type: 'sofa', style: 'sofa' }, 'modular-corner': { type: 'sofa', style: 'corner' },
    'modular-single-seat': { type: 'sofa', style: 'single' },
    'round-lounge-table': { type: 'round-table' }, 'lounge-coffee-table': { type: 'rect-table' },
    'gas-bbq': { type: 'bbq', style: 'gas' }, 'kettle-bbq': { type: 'bbq', style: 'kettle' },
    'compact-car': { type: 'car', style: 'compact' }, suv: { type: 'car', style: 'suv' },
    bicycle: { type: 'bike', style: 'bicycle' }, 'cargo-bicycle': { type: 'bike', style: 'cargo' },
    scooter: { type: 'bike', style: 'scooter' }, motorbike: { type: 'bike', style: 'motorbike' },
    deck: { type: 'patio', surface: 'wood' }, 'greenhouse-bay': { type: 'greenhouse' }, '3-bay-greenhouse': { type: 'greenhouse' },
  };
  function migrate(it) {
    if (!it || typeof it !== 'object') return it;
    // The Table piece with two styles became two resizable pieces.
    if (it.type === 'table') { it.type = it.style === 'coffee' ? 'rect-table' : 'round-table'; delete it.style; }
    // Straight paths became paths whose corners have radius 0.
    if (it.type === 'straight-path') {
      it.type = 'curved-path';
      if (Array.isArray(it.pts)) it.pts = it.pts.map((p, k, a) => (k > 0 && k < a.length - 1 ? [p[0], p[1], 0] : [p[0], p[1]]));
    }
    // The pond was a resizable picture. Now it is a shape with points, the same as a curved bed.
    if (it.type === 'water-feature' && !Array.isArray(it.pts) && Number.isFinite(+it.w) && Number.isFinite(+it.h)) {
      const t = (+it.rot || 0) * Math.PI / 180, sx = it.w / 6, sy = it.h / 4, cx = +it.cx || 0, cy = +it.cy || 0;
      it.pts = POND_POINTS.map(([x, y]) => {
        const a = x * sx, b = y * sy;
        return [Math.round((cx + a * Math.cos(t) - b * Math.sin(t)) * 4) / 4, Math.round((cy + a * Math.sin(t) + b * Math.cos(t)) * 4) / 4];
      });
    }
    const r = RENAMED[it.type];
    if (r) {
      const wasRaised = it.type === 'growing-bed' && it.style === 'raised';
      Object.assign(it, r);
      if (wasRaised) it.raised = true;
    }
    const def = DEFS[it.type];
    if (def && def.styles) it.style = styleOf(def, it.style);
    else if (def) delete it.style;
    // Curved beds made before fills existed keep their leafy look.
    if (def && def.fills && !fillsOf(def).includes(it.fill)) it.fill = it.type === 'curved-bed' ? 'greenery' : fillsOf(def)[0];
    if (def && def.shapes && !def.shapes[it.shape]) it.shape = Object.keys(def.shapes)[0];
    if (def && def.roofs && !def.roofs[it.roof]) it.roof = Object.keys(def.roofs)[0];
    if (def && def.surfaces && !def.surfaces[it.surface]) it.surface = Object.keys(def.surfaces)[0];
    const size = def && !def.resize && styleSize(def, it.style, it.shallow);
    if (size) [it.w, it.h] = size;
    return it;
  }

  /* ---------- State ---------- */
  // A plan has one or more floors. Garden plans always have one. Floors go from the lowest to the highest.
  const MAIN_FLOOR = 'Main floor';
  const newPlan = () => ({ ...(SPACE === 'home' ? { w: 30, h: 24 } : { w: 44, h: 30 }), floors: [{ name: MAIN_FLOOR, items: [] }], floor: 0 });
  // Plans saved before floors had one list of items. That list becomes the main floor.
  function normalizePlan(p) {
    if (!Array.isArray(p.floors) || !p.floors.length) p.floors = [{ name: MAIN_FLOOR, items: Array.isArray(p.items) ? p.items : [] }];
    delete p.items;
    p.floors = p.floors.map(f => ({ name: String((f && f.name) || MAIN_FLOOR).slice(0, 24), items: Array.isArray(f && f.items) ? f.items : [] }));
    p.floor = Math.min(Math.max(Math.round(+p.floor) || 0, 0), p.floors.length - 1);
    soloMain(p);
    return p;
  }
  // A plan with one floor calls it the main floor, unless you gave it your own name.
  const AUTO_FLOOR = /^(\d+(st|nd|rd|th) floor|Basement|Lower floor|Floor \d+)$/;
  function soloMain(p) { if (p.floors.length === 1 && AUTO_FLOOR.test(p.floors[0].name)) p.floors[0].name = MAIN_FLOOR; }
  let state = load() || { active: 'A', fadeTrees: false, plans: { A: newPlan(), B: newPlan() } };
  // Sun view settings. They stay in this browser and are not part of a plan.
  state.sun = Object.assign({ on: false, lat: 40, north: 0, date: null, minutes: 600 }, state.sun);
  if (SPACE !== 'garden') { state.sun.on = false; state.fadeTrees = false; } // No sun view or trees indoors.
  if (!/^\d\d-\d\d$/.test(state.sun.date || '')) state.sun.date = new Date().toISOString().slice(5, 10);
  let selected = null;      // uid of the selected item
  let selectedPt = null;    // index of the selected point on a curved shape
  const undoStack = [], redoStack = [];
  const plan = () => state.plans[state.active];
  const floorOf = (p = plan()) => p.floors[p.floor];
  const allItems = (p = plan()) => p.floors.flatMap(f => f.items);
  const find = uid => floorOf().items.find(i => i.uid === uid);
  const uid = () => Math.random().toString(36).slice(2, 10);

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (!(s && s.plans && s.plans.A && s.plans.B)) return null;
      // Drop pieces that no longer exist in the catalog.
      for (const k of ['A', 'B']) {
        normalizePlan(s.plans[k]);
        for (const f of s.plans[k].floors) f.items = f.items.map(migrate).filter(i => i && DEFS[i.type]);
      }
      return s;
    } catch { return null; }
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ } }

  // Call before a change. The snapshot holds only the plans, not the view.
  function checkpoint(snapshot) {
    undoStack.push(snapshot || JSON.stringify(state.plans));
    if (undoStack.length > 100) undoStack.shift();
    redoStack.length = 0;
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(state.plans));
    state.plans = JSON.parse(undoStack.pop());
    afterHistory();
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(state.plans));
    state.plans = JSON.parse(redoStack.pop());
    afterHistory();
  }
  function afterHistory() {
    if (selected && !find(selected)) selected = null;
    selectedPt = null;
    save(); renderAll();
  }

  /* ---------- Geometry ---------- */
  const snap = v => Math.round(v / SNAP) * SNAP;
  const fmt = v => {
    if (SPACE !== 'home') return `${+v.toFixed(2)}′`;
    const ft = Math.floor(v + 1e-6), inch = Math.round((v - ft) * 12);
    return inch ? `${ft}′ ${inch}″` : `${ft}′`;
  };
  /* ---------- Units ---------- */
  // Sizes are stored in feet. Indoors, each piece shows the unit that is normal for it:
  // inches for furniture, appliances, doors, and windows; feet and inches for walls and stairs.
  const unitOf = def => (SPACE !== 'home' ? 'ft' : def.unit || 'in');
  function fmtLen(v, unit) {
    if (unit !== 'in') return fmt(v);
    const half = Math.round(v * 24), whole = Math.floor(half / 2);
    return `${whole}${half % 2 ? '½' : ''}″`;
  }
  // Read a typed length, in feet. Accepts 30, 30", 30 in, 2' 6", 2'6, 2.5', 6 ft, 23 1/2", and 23½.
  // A plain number uses the piece's unit. Returns NaN for anything else.
  function parseLen(text, unit) {
    let t = String(text).trim().toLowerCase()
      .replace(/[″“”]/g, '"').replace(/[′’‘]/g, "'")
      .replace(/½/g, '.5').replace(/¼/g, '.25').replace(/¾/g, '.75')
      .replace(/\s*(feet|foot|ft)\.?/g, "'").replace(/\s*(inches|inch|in)\.?/g, '"')
      .replace(/(\d+)\s+(\d+)\/(\d+)/g, (m, a, b, c) => String(+a + b / c))
      .replace(/(\d+)\/(\d+)/g, (m, b, c) => String(b / c));
    const m = t.match(/^(?:(\d*\.?\d+)\s*')?\s*(?:(\d*\.?\d+)\s*("?))?$/);
    if (!m || (m[1] === undefined && m[2] === undefined)) return NaN;
    if (m[1] !== undefined) return +m[1] + (m[2] !== undefined ? +m[2] / 12 : 0);
    if (m[3] === '"' || unit === 'in') return +m[2] / 12;
    return +m[2];
  }
  // A size field: a text field with units indoors, a number field in feet outdoors.
  function sizeInput(id, label, ft, def, min = 1) {
    if (SPACE !== 'home') {
      return `<label class="field">${label} (ft)<input id="${id}" type="number" min="${min}" max="200" step="${SNAP}" value="${ft}"></label>`;
    }
    const unit = unitOf(def);
    return `<label class="field">${label}<input id="${id}" type="text" inputmode="text" autocomplete="off" spellcheck="false" data-unit="${unit}" value="${fmtLen(ft, unit)}" aria-describedby="unit-tip"></label>`;
  }
  // Read a size field in feet: typed sizes are exact to ½ in indoors, and snap to the grid outdoors.
  const MIN_SIZE = SPACE === 'home' ? 0.25 : 1;
  function readSize(input) {
    const v = SPACE === 'home' ? parseLen(input.value, input.dataset.unit) : +input.value;
    if (!Number.isFinite(v) || v <= 0) return NaN;
    const r = SPACE === 'home' ? Math.round(v * 24) / 24 : snap(v);
    return Math.min(Math.max(r, MIN_SIZE), 200);
  }

  // The size of an item's rotated footprint, in feet.
  function bbox(it) {
    const r = it.rot * Math.PI / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
    return [+(c * it.w + s * it.h).toFixed(3), +(s * it.w + c * it.h).toFixed(3)];
  }

  // The center of an item, in feet.
  function center(it) {
    if (!isShape(it)) return [it.cx, it.cy];
    const b = ptsBox(it.pts);
    return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }

  // Shift a curved shape by (dx, dy), kept on the board.
  function shiftShape(it, dx, dy, from = it.pts) {
    const p = plan(), b = ptsBox(from);
    dx = Math.min(Math.max(dx, -b.x0), Math.max(p.w - b.x1, -b.x0));
    dy = Math.min(Math.max(dy, -b.y0), Math.max(p.h - b.y1, -b.y0));
    it.pts = from.map(([x, y, ...r]) => [x + dx, y + dy, ...r]);
  }

  // Move an item so its center is near (cx, cy), snapped to the grid and kept on the board.
  const OVERHANG = new Set(['tree', 'building', 'bush', 'parasol']);
  function place(it, cx, cy) {
    if (isShape(it)) {
      const [bx, by] = center(it);
      shiftShape(it, snap(cx - bx), snap(cy - by));
      return;
    }
    const p = plan(), [bw, bh] = bbox(it);
    let left = snap(cx - bw / 2), top = snap(cy - bh / 2);
    if (OVERHANG.has(it.type)) {
      // Trees, bushes, parasols, and buildings can hang over the edge. Enough stays on the board to select:
      // 2 ft or a third of the piece, whichever is larger.
      const kx = Math.min(bw, Math.max(2, bw / 3)), ky = Math.min(bh, Math.max(2, bh / 3));
      left = Math.min(Math.max(left, kx - bw), p.w - kx);
      top = Math.min(Math.max(top, ky - bh), p.h - ky);
    } else {
      left = Math.min(Math.max(left, 0), Math.max(p.w - bw, 0));
      top = Math.min(Math.max(top, 0), Math.max(p.h - bh, 0));
    }
    it.cx = left + bw / 2;
    it.cy = top + bh / 2;
  }

  // Rotation helpers for any angle.
  function rotFns(deg) {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return { fwd: (x, y) => [c * x - s * y, s * x + c * y], inv: (x, y) => [c * x + s * y, -s * x + c * y] };
  }

  // Resize from the item's local top-left corner toward the pointer (feet).
  function resizeTo(it, px, py) {
    const def = { resize: resizeMode(it) }, { fwd, inv } = rotFns(it.rot);
    const [ox, oy] = fwd(-it.w / 2, -it.h / 2);
    const x0 = it.cx + ox, y0 = it.cy + oy;
    let [lw, lh] = inv(px - x0, py - y0);
    lw = Math.min(Math.max(snap(lw), MIN_SIZE), 200);
    lh = def.resize === 'both' ? Math.min(Math.max(snap(lh), MIN_SIZE), 200) : it.h;
    if (DEFS[it.type].tieH) lh = DEFS[it.type].tieH(lw);
    if (def.resize === 'uniform') lw = lh = Math.min(Math.max(snap(Math.max(lw, inv(px - x0, py - y0)[1])), MIN_SIZE), 200);
    it.w = lw; it.h = lh;
    const [hx, hy] = fwd(lw / 2, lh / 2);
    it.cx = x0 + hx; it.cy = y0 + hy;
  }

  /* ---------- Sun and shadows ---------- */
  // Typical heights in feet. Pieces not listed are flat and cast no shadow.
  const HEIGHTS = {
    fence: 6, building: 12, greenhouse: 8, tree: 25, bush: 4, hedge: 4,
    planter: 2, bin: 3.5, pergola: 9, trellis: 6, 'chicken-coop': 5, 'dog-house': 3, 'ac-unit': 3, 'rain-barrel': 3.5, beehive: 2.5,
    parasol: 8, 'swing-set': 8, slide: 6, trampoline: 3, car: 5.5,
    'standing-adult': 5.5, 'walking-adult': 5.5, 'walking-child': 3.5, 'kneeling-gardener': 3, 'seated-upright': 4, cellist: 4, drummer: 4,
  };
  // Pieces with a raised canopy: the shadow starts at these fractions of the height.
  const CANOPY = { tree: [0.3, 1], parasol: [0.8, 0.9], pergola: [0.85, 1] };
  const ROUND = new Set(['parasol', 'trampoline']);
  const heightOf = it => (isShape(it) ? 0 : (it.height ?? HEIGHTS[it.type] ?? 0));
  const sunNow = () => SUN.position(state.sun.lat, state.sun.date, state.sun.minutes);

  function circlePts(cx, cy, r, n = 20) {
    return Array.from({ length: n }, (_, k) => [cx + r * Math.cos(2 * Math.PI * k / n), cy + r * Math.sin(2 * Math.PI * k / n)]);
  }
  // The outline of a piece on the ground, in feet.
  function footprint(it) {
    if (resizeMode(it) === 'uniform' || ROUND.has(it.type)) return circlePts(it.cx, it.cy, it.w / 2);
    const { fwd } = rotFns(it.rot);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const [x, y] = fwd(sx * it.w / 2, sy * it.h / 2);
      return [it.cx + x, it.cy + y];
    });
  }
  // Convex hull (monotone chain). Every result winds the same way.
  function hull(pts) {
    const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = list => {
      const out = [];
      for (const q of list) {
        while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
        out.push(q);
      }
      out.pop();
      return out;
    };
    return half(P).concat(half(P.slice().reverse()));
  }
  // Shadow outlines of one piece for a sun position.
  function shadowPolys(it, sun) {
    const h = heightOf(it);
    if (h <= 0) return [];
    const t = 1 / Math.tan(sun.alt * Math.PI / 180);
    const b = (state.sun.north + sun.az + 180) * Math.PI / 180;
    const off = z => { const L = Math.min(z * t, 150); return [Math.sin(b) * L, -Math.cos(b) * L]; };
    const shift = (pts, [dx, dy]) => pts.map(([x, y]) => [x + dx, y + dy]);
    const fp = footprint(it), c = CANOPY[it.type];
    if (!c) return [hull(fp.concat(shift(fp, off(h))))];
    const trunk = circlePts(it.cx, it.cy, it.type === 'tree' ? Math.max(it.w * 0.04, 0.35) : 0.12, 8);
    return [hull(shift(fp, off(h * c[0])).concat(shift(fp, off(h * c[1])))), hull(trunk.concat(shift(trunk, off(h * c[0]))))];
  }

  function renderShadows() {
    const host = board.querySelector('#shadows');
    if (!host) return;
    host.textContent = '';
    renderCompass();
    renderSunPanel();
    if (!state.sun.on) return;
    const p = plan(), sun = sunNow();
    if (sun.alt < 1) {
      el('rect', { width: p.w * PX, height: p.h * PX, fill: '#1d2b4a' }, host); // Night is blue.
      return;
    }
    const d = floorOf(p).items.flatMap(it => shadowPolys(it, sun))
      .map(poly => 'M' + poly.map(([x, y]) => `${(x * PX).toFixed(1)} ${(y * PX).toFixed(1)}`).join('L') + 'Z').join('');
    if (d) el('path', { d, fill: '#1f3a2e' }, host);
  }

  // A compass in the board corner: the north arrow, and the sun's direction when the sun view is on.
  // Click or drag the compass to point north (in steps of 15°).
  const COMPASS_R = 26;
  const compassCenter = () => [plan().w * PX - COMPASS_R - 12, COMPASS_R + 12];
  function renderCompass() {
    const host = board.querySelector('#compass');
    if (!host) return;
    host.textContent = '';
    const glow = board.querySelector('#sunglow');
    if (glow) glow.textContent = '';
    if (SPACE !== 'garden') return;
    const R = COMPASS_R, [x, y] = compassCenter();
    const g = el('g', { transform: `translate(${x} ${y})`, class: 'compass-dial' }, host);
    el('title', {}, g).textContent = `North is ${state.sun.north}°. Click or drag to point north.`;
    el('circle', { r: R, fill: bc().compass, 'fill-opacity': .9, stroke: bc().border, 'stroke-width': 1.2 }, g);
    const n = el('g', { transform: `rotate(${state.sun.north})` }, g);
    el('path', { d: `M0 ${-R + 5}L5 2L0 -2L-5 2Z`, fill: bc().needle }, n);
    const t = el('text', { y: -R - 4, 'text-anchor': 'middle', class: 'compass-n' }, n);
    t.textContent = 'N';
    if (!state.sun.on) return;
    const sun = sunNow(), b = (state.sun.north + sun.az) * Math.PI / 180, up = sun.alt >= 1;
    el('circle', { cx: Math.sin(b) * R, cy: -Math.cos(b) * R, r: 6, fill: up ? '#f2b632' : '#9baf96', stroke: '#fff', 'stroke-width': 1.5 }, g);
    if (up) renderSunlight(sun, Math.sin(b), -Math.cos(b), host);
  }

  // Warm light that falls from the sun's side of the board, and a sun on that edge.
  function renderSunlight(sun, vx, vy, iconHost) {
    const host = board.querySelector('#sunglow');
    if (!host) return;
    host.textContent = '';
    const p = plan(), W = p.w * PX, H = p.h * PX;
    // Low sun is orange and strong at the edge. High sun is pale yellow.
    const low = Math.max(0, 1 - sun.alt / 35);
    const color = low > 0.5 ? '#ff9f43' : low > 0.15 ? '#ffc157' : '#ffe08a';
    const id = 'sun-glow';
    const gr = el('linearGradient', { id, x1: .5 + vx / 2, y1: .5 + vy / 2, x2: .5 - vx / 2, y2: .5 - vy / 2 }, host);
    el('stop', { offset: 0, 'stop-color': color, 'stop-opacity': .3 + .15 * low }, gr);
    el('stop', { offset: .55, 'stop-color': color, 'stop-opacity': 0 }, gr);
    el('rect', { width: W, height: H, fill: `url(#${id})` }, host);
    // Near sunrise and sunset, the whole board turns a little warm.
    if (sun.alt < 12) el('rect', { width: W, height: H, fill: '#ff8a3d', 'fill-opacity': ((12 - sun.alt) / 11 * 0.12).toFixed(3) }, host);

    // A point on the board edge, in the direction (dx, dy) from the board center.
    const inset = 22, hw = W / 2 - inset, hh = H / 2 - inset;
    const edge = (dx, dy) => {
      const k = Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity);
      return [W / 2 + dx * k, H / 2 + dy * k];
    };

    // The sun's path for the whole day, as a faint dotted line along the edge.
    const rs = SUN.riseSet(state.sun.lat, state.sun.date);
    if (rs !== 'down') {
      const [from, to] = rs === 'up' ? [0, 1440] : rs;
      const pts = [];
      for (let m = from; m <= to; m += 5) {
        const az = (state.sun.north + SUN.position(state.sun.lat, state.sun.date, m).az) * Math.PI / 180;
        pts.push(edge(Math.sin(az), -Math.cos(az)));
      }
      el('polyline', { points: pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '), class: 'sun-path' }, iconHost);
    }

    // The sun sits on its path. A low sun is small and orange. A high sun is full size and yellow.
    const high = Math.min(1, sun.alt / 40), size = 0.5 + 0.5 * high;
    const fill = high < 0.35 ? '#f4a340' : high < 0.7 ? '#f6b93b' : '#f8c43a';
    const ray = high < 0.35 ? '#d9771a' : '#e0a020';
    const [sx, sy] = edge(vx, vy);
    const g = el('g', { transform: `translate(${sx} ${sy}) scale(${size.toFixed(2)})`, class: 'sun-icon' }, iconHost);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, r2 = 16 + 4 * high;
      el('line', { x1: Math.cos(a) * 14, y1: Math.sin(a) * 14, x2: Math.cos(a) * r2, y2: Math.sin(a) * r2, stroke: ray, 'stroke-width': 2.5, 'stroke-linecap': 'round' }, g);
    }
    el('circle', { r: 10, fill, stroke: ray, 'stroke-width': 2 }, g);
    const t = el('title', {}, g);
    t.textContent = `Sun: ${Math.round(sun.alt)}° high, in the ${SUN.compassName(sun.az)}`;
  }

  const clockText = m => {
    const h = Math.floor(m / 60) % 24, mm = String(Math.round(m % 60)).padStart(2, '0');
    return `${h % 12 || 12}:${mm} ${h < 12 ? 'am' : 'pm'}`;
  };
  function renderSunPanel() {
    const panel = $('#sun-panel');
    panel.hidden = !state.sun.on;
    if (!state.sun.on) return;
    const s = state.sun, rs = SUN.riseSet(s.lat, s.date);
    $('#sun-time-text').textContent = clockText(s.minutes);
    const day = rs === 'up' ? 'The sun does not set today.' : rs === 'down' ? 'The sun does not rise today.'
      : `Sunrise ${clockText(rs[0])}, sunset ${clockText(rs[1])}.`;
    $('#sun-readout').textContent = day;
    for (const [id, v] of [['sun-time', s.minutes], ['sun-lat', s.lat], ['sun-north', s.north]]) {
      if (document.activeElement !== $('#' + id)) $('#' + id).value = v;
    }
    if (document.activeElement !== $('#sun-date')) $('#sun-date').value = `${new Date().getFullYear()}-${s.date}`;
    $('#sun-north-text').textContent = `${s.north}°`;
    $('#sun-setup-summary').textContent = `Location & north: ${s.lat}°, ${s.north}°`;
  }

  const clampPt = (x, y) => [Math.min(Math.max(snap(x), 0), plan().w), Math.min(Math.max(snap(y), 0), plan().h)];

  /* ---------- DOM helpers ---------- */
  const $ = sel => document.querySelector(sel);
  // Board colors for each color mode. Exports and prints always use the light colors.
  const BOARD_COLORS = {
    light: { ground: '#ffffff', minor: '#efefef', major: '#dedede', ruler: '#5f6660', border: '#8c958a', compass: '#ffffff', needle: '#233b32', label: '#1f2421' },
    dark: { ground: '#181c1a', minor: '#1f2421', major: '#2c332f', ruler: '#9ea8a1', border: '#4d5750', compass: '#232925', needle: '#e6ebe7', label: '#e6ebe7' },
  };
  let boardMode = null; // Set to 'light' while an export or print draws the board.
  const bc = () => BOARD_COLORS[boardMode || (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')];

  function el(tag, attrs = {}, parent) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  }
  const board = $('#board');

  /* ---------- Library ---------- */
  // Other words that find a piece in search: old names and common synonyms.
  const ALIASES = {
    'standing-adult': 'adult', 'walking-adult': 'adult', 'seated-upright': 'adult seated', 'kneeling-gardener': 'gardener kneeling',
    bbq: 'bbq barbecue', 'curved-path': 'walkway walk sidewalk curved straight path', wall: 'wall room walls', door: 'door entry', stairs: 'stairs steps staircase', sunlounger: 'sunlounger sun lounger', bin: 'wheelie bin compost',
    jacuzzi: 'jacuzzi spa', bed: 'bed raised', 'water-feature': 'water feature fountain',
    'lounging-blanket': 'lounging blanket', 'sunbathing-towel': 'sunbathing towel',
    'reclining-in-hammock': 'hammock reclining relaxing', lawn: 'grass turf yard', patio: 'deck timber wood decking pavers concrete gravel',
    gate: 'gate opening', 'fire-pit': 'fire firepit campfire', 'ac-unit': 'air conditioner condenser hvac',
    'chicken-coop': 'chickens hens', dog: 'pet puppy', cat: 'pet kitten', 'dog-house': 'kennel dog', 'bird-bath': 'birds birdbath',
    'rain-barrel': 'water butt rainwater', 'hose-reel': 'hose water',
  };
  const searchText = p => [p.name, ...Object.values(p.styles || {}).map(st => st[0]), ALIASES[p.id] || '']
    .join(' ').toLowerCase();
  function renderLibrary() {
    const q = $('#search').value.trim().toLowerCase();
    const host = $('#categories');
    host.textContent = '';
    for (const cat of CATALOG) {
      // A match on the section title shows the whole section.
      const catHit = cat.name.toLowerCase().includes(q);
      const pieces = cat.pieces.filter(p => !p.hidden && (!q || catHit || searchText(p).includes(q)));
      if (!pieces.length) continue;
      const det = document.createElement('details');
      det.open = true;
      det.innerHTML = `<summary><span class="cat-name">${cat.name}</span></summary>`;
      const grid = document.createElement('div');
      grid.className = 'cards';
      for (const p of pieces) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'card';
        b.dataset.type = p.id;
        b.setAttribute('aria-label', `Add ${p.name}`);
        const tw = p.id === 'fence' || p.id === 'trellis' ? 8 : p.id === 'gate' ? 5 : (p.kind === 'custom' || p.kind === 'bed' ? Math.min(p.w, 8) : p.w);
        const th = p.id === 'fence' || p.id === 'trellis' || p.id === 'gate' ? 0.5 : (p.kind === 'custom' || p.kind === 'bed' ? Math.min(p.h, 6) : p.h);
        b.innerHTML = `<span class="thumb"><img alt="" draggable="false" src="${hrefFor(p.id, tw, th)}"></span>` +
          `<span class="name">${p.name}</span>`;
        grid.appendChild(b);
      }
      det.appendChild(grid);
      host.appendChild(det);
    }
  }

  /* ---------- Board ---------- */
  function boardSize() {
    const p = plan();
    return [M.l + p.w * PX + M.r, M.t + p.h * PX + M.b];
  }

  function renderBoard() {
    const p = plan(), W = p.w * PX, H = p.h * PX, [vw, vh] = boardSize();
    board.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    board.textContent = '';
    document.body.classList.toggle('fade-trees', state.fadeTrees);

    const defs = el('defs', {}, board);
    defs.innerHTML = PATTERNS;
    const minor = el('pattern', { id: 'g1', width: PX, height: PX, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: `M${PX} 0V${PX}M0 ${PX}H${PX}`, stroke: bc().minor, 'stroke-width': 1, fill: 'none' }, minor);
    const major = el('pattern', { id: 'g5', width: PX * 5, height: PX * 5, patternUnits: 'userSpaceOnUse' }, defs);
    el('rect', { width: PX * 5, height: PX * 5, fill: 'url(#g1)' }, major);
    el('path', { d: `M${PX * 5} 0V${PX * 5}M0 ${PX * 5}H${PX * 5}`, stroke: bc().major, 'stroke-width': 1.3, fill: 'none' }, major);

    // Rulers every 5 ft.
    const rulers = el('g', { 'font-family': 'Inter, sans-serif', 'font-size': 11, fill: bc().ruler }, board);
    for (let x = 0; x <= p.w; x += 5) {
      const t = el('text', { x: M.l + x * PX, y: M.t - 8, 'text-anchor': 'middle' }, rulers);
      t.textContent = `${x}′`;
    }
    for (let y = 0; y <= p.h; y += 5) {
      const t = el('text', { x: M.l - 6, y: M.t + y * PX + 4, 'text-anchor': 'end' }, rulers);
      t.textContent = `${y}′`;
    }
    // A scale bar under the board, the way a drawing shows it: 10 ft in two 5 ft parts.
    const sy = M.t + H + 14, sb = el('g', { 'pointer-events': 'none' }, board);
    el('rect', { x: M.l, y: sy, width: 10 * PX, height: 5, fill: 'none', stroke: bc().ruler, 'stroke-width': 1 }, sb);
    el('rect', { x: M.l, y: sy, width: 5 * PX, height: 5, fill: bc().ruler }, sb);
    const st = el('text', { x: M.l + 10 * PX + 8, y: sy + 6, 'font-family': 'Inter, sans-serif', 'font-size': 11, fill: bc().ruler }, sb);
    st.innerHTML = '10 ft<tspan class="scale-ratio">  ·  prints at ¼″ = 1′</tspan>';

    const plotEl = el('g', { id: 'plot', transform: `translate(${M.l} ${M.t})` }, board);
    el('rect', { width: W, height: H, fill: bc().ground }, plotEl);
    el('rect', { width: W, height: H, fill: 'url(#g5)' }, plotEl);
    el('rect', { x: .8, y: .8, width: W - 1.6, height: H - 1.6, fill: 'none', stroke: bc().border, 'stroke-width': 1.6 }, plotEl);

    if (!floorOf(p).items.length) {
      const t = el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'empty-hint' }, plotEl);
      t.textContent = 'Drag pieces here to start your plan';
      // A small sprout grows above the empty-board hint.
      const sprout = el('g', { transform: `translate(${W / 2} ${H / 2 - 30}) scale(1.8)`, class: 'empty-sprout', 'aria-hidden': 'true' }, plotEl);
      sprout.innerHTML = '<g class="grow"><path d="M0 0V-22" stroke="#2e6b3a" stroke-width="2.2" stroke-linecap="round" fill="none"/>' +
        '<path d="M0 -12C-4 -20 -13 -21 -17 -17C-13 -12 -5 -11 0 -12Z" fill="#84ad45" stroke="#2e6b3a" stroke-width="1.2"/>' +
        '<path d="M0 -18C4 -27 13 -28 17 -24C13 -18 5 -17 0 -18Z" fill="#84ad45" stroke="#2e6b3a" stroke-width="1.2"/></g>';
    }

    // Pieces are cropped at the board edge, so a tree or building can hang over it.
    // The floor below shows faded, so that walls and stairs line up. It is not part of the image or the print.
    if (p.floor > 0 && state.showBelow !== false) {
      const below = el('g', { class: 'floor-below', 'clip-path': 'url(#plot-clip)', 'pointer-events': 'none', opacity: .25 }, plotEl);
      const under = p.floors[p.floor - 1].items.map((it, i) => [it, i]).sort((a, b) => (DEFS[a[0].type].layer - DEFS[b[0].type].layer) || (a[1] - b[1]));
      for (const [it] of under) { const g = pieceEl(it); g.removeAttribute('data-uid'); g.removeAttribute('class'); below.appendChild(g); }
    }
    const layer = el('g', { id: 'pieces', 'clip-path': 'url(#plot-clip)' }, plotEl);
    const order = floorOf(p).items.map((it, i) => [it, i])
      .sort((a, b) => (DEFS[a[0].type].layer - DEFS[b[0].type].layer) || (a[1] - b[1]));
    const tall = ([it]) => state.sun.on && heightOf(it) > 0;
    for (const o of order) if (!tall(o)) layer.appendChild(pieceEl(o[0]));
    const clip = el('clipPath', { id: 'plot-clip' }, defs);
    el('rect', { width: W, height: H }, clip);
    el('g', { id: 'shadows', opacity: .28, 'clip-path': 'url(#plot-clip)', 'pointer-events': 'none' }, layer);
    for (const o of order) if (tall(o)) layer.appendChild(pieceEl(o[0]));

    el('g', { id: 'sunglow', 'pointer-events': 'none' }, plotEl);
    el('g', { id: 'labels' }, plotEl);
    el('g', { id: 'selection' }, plotEl);
    el('g', { id: 'compass' }, plotEl);
    renderLabels();
    renderSelection();
    renderShadows();
  }

  const transformFor = it => `translate(${it.cx * PX} ${it.cy * PX}) rotate(${it.rot}) translate(${-it.w * PX / 2} ${-it.h * PX / 2})`;

  function pieceEl(it) {
    const def = DEFS[it.type];
    const g = el('g', { class: 'piece' + (def.bigTree ? ' big-tree' : '') + (isShape(it) ? ' shape' : '') + (it.locked ? ' locked' : ''), 'data-uid': it.uid });
    if (isShape(it)) {
      g.innerHTML = shapeInner(it.type, it.pts, it.width, it.surface, it.fill);
    } else {
      g.setAttribute('transform', transformFor(it));
      el('image', { href: hrefFor(it.type, it.w, it.h, it), width: it.w * PX, height: it.h * PX, preserveAspectRatio: 'none' }, g);
      el('rect', { width: it.w * PX, height: it.h * PX, fill: 'transparent' }, g);
    }
    if (it.type === 'water-feature') g.classList.add('pond');
    const title = el('title', {}, g);
    title.textContent = it.label ? `${def.name}: ${it.label}` : def.name;
    return g;
  }

  // Update one piece in place (used while it moves, for smooth drags).
  function updatePiece(it, artChanged) {
    const g = board.querySelector(`[data-uid="${it.uid}"]`);
    if (!g) return renderBoard();
    if (isShape(it)) {
      const title = g.querySelector('title');
      g.innerHTML = shapeInner(it.type, it.pts, it.width, it.surface, it.fill);
      if (title) g.appendChild(title);
    } else {
      g.setAttribute('transform', transformFor(it));
      if (artChanged) {
        const [img, hit] = g.children;
        img.setAttribute('href', hrefFor(it.type, it.w, it.h, it));
        for (const n of [img, hit]) { n.setAttribute('width', it.w * PX); n.setAttribute('height', it.h * PX); }
      }
    }
    renderLabels();
    renderSelection();
    renderShadows();
  }

  function renderLabels() {
    const host = board.querySelector('#labels');
    if (!host) return;
    host.textContent = '';
    for (const it of floorOf().items) {
      if (!it.label) continue;
      const [cx, cy] = center(it);
      const t = el('text', { x: cx * PX, y: cy * PX + 4, 'text-anchor': 'middle', class: 'piece-label' }, host);
      t.textContent = it.label;
    }
  }

  function renderSelection() {
    const host = board.querySelector('#selection');
    if (!host) return;
    host.textContent = '';
    const it = selected && find(selected);
    if (!it) return;
    if (isShape(it)) {
      const closed = CLOSED.has(it.type);
      el('path', { d: `M${it.pts.map(p => `${p[0] * PX} ${p[1] * PX}`).join('L')}${closed ? 'Z' : ''}`, class: 'sel-poly' }, host);
      if (it.locked) { const b = ptsBox(it.pts); lockBadge(host, b.x1 * PX, b.y0 * PX); return; }
      it.pts.forEach((p, i) => {
        el('circle', { cx: p[0] * PX, cy: p[1] * PX, r: 7, class: 'handle pt' + (i === selectedPt ? ' active' : ''), 'data-pt': i }, host);
      });
      return;
    }
    const g = el('g', { transform: transformFor(it) }, host);
    const W = it.w * PX, H = it.h * PX;
    el('rect', { x: -3, y: -3, width: W + 6, height: H + 6, rx: 4, class: 'sel-box' + (it.locked ? ' locked' : '') }, g);
    if (it.locked) { lockBadge(g, W + 3, -3); return; }
    const def = DEFS[it.type];
    if (def.resize === 'both' || def.resize === 'uniform') el('circle', { cx: W, cy: H, r: 7, class: 'handle', 'data-handle': '1' }, g);
    if (def.resize === 'length') el('circle', { cx: W, cy: H / 2, r: 7, class: 'handle ew', 'data-handle': '1' }, g);
  }

  // A small lock at the corner of the selection, so that a locked piece explains why it does not move.
  function lockBadge(host, x, y) {
    const g = el('g', { transform: `translate(${x} ${y})`, class: 'lock-badge', 'aria-hidden': 'true' }, host);
    el('circle', { r: 10 }, g);
    el('path', { d: 'M-4 -1h8v6h-8zM-2.5 -1v-2.5a2.5 2.5 0 0 1 5 0V-1' }, g);
  }

  /* ---------- Inspector ---------- */
  // Redraw the panel, and keep keyboard focus on the same control so that Tab order is not lost.
  function renderInspector() {
    const boxes = [$('#plan-settings'), $('#inspector')], active = document.activeElement;
    const box = boxes.find(b => b.contains(active));
    const had = box ? (active.id || (box.id === 'inspector' ? 'insp-title' : 'plan-title')) : null;
    drawPlanSettings();
    drawInspector();
    if (had) ($('#' + had) || $('#insp-title') || $('#plan-title')).focus();
  }

  // The plan's own settings. This panel always shows, above the sun controls.
  function drawPlanSettings() {
    const box = $('#plan-settings'), p = plan();
    box.innerHTML = `<h3 id="plan-title" tabindex="-1">Plan ${state.active}</h3>` +
      '<div class="pair">' +
      `<label class="field">Width (ft)<input id="plan-w" type="number" min="5" max="200" step="1" value="${p.w}"></label>` +
      `<label class="field">Length (ft)<input id="plan-h" type="number" min="5" max="200" step="1" value="${p.h}"></label>` +
      '</div>' +
      `<p class="muted">${(p.w * p.h).toLocaleString()} sq ft</p>` +
      (selected && find(selected) ? '' : '<p class="tip">Select a piece on the board to rotate, resize, or label it.</p>');

    for (const id of ['plan-w', 'plan-h']) {
      $('#' + id).addEventListener('change', () => {
        const w = Math.round(+$('#plan-w').value), h = Math.round(+$('#plan-h').value);
        if (!(w >= 5 && w <= 200 && h >= 5 && h <= 200)) { renderInspector(); return; }
        if (w === p.w && h === p.h) return;
        checkpoint();
        p.w = w; p.h = h;
        for (const item of allItems(p)) { const [cx, cy] = center(item); place(item, cx, cy); }
        save(); renderAll();
      });
    }
  }

  // The selected piece. The panel hides when nothing is selected.
  function drawInspector() {
    const box = $('#inspector');
    const it = selected && find(selected);
    box.hidden = !it;
    if (!it) { box.innerHTML = ''; return; }
    const def = DEFS[it.type];
    // Fixed-size pieces show their size. Resizable pieces show it in their fields.
    let body = isShape(it) || def.resize ? '' : `<p class="muted">${fmtLen(it.w, unitOf(def))} × ${fmtLen(it.h, unitOf(def))}</p>`;
    if (CLOSED.has(it.type)) {
      body = `<p class="muted">Area: ${Math.round(curveArea(it.pts))} sq ft<br>Edge: ${Math.round(curveLength(it.pts, true))} ft</p>`;
    } else if (WALLS.has(it.type)) {
      const L = curveLength(it.pts, false, true);
      body = `<p class="muted">Length: ${fmt(Math.round(L * 4) / 4)}</p>` +
        '<label class="field">Thickness<select id="in-thick">' +
        [[1 / 3, '4″ (inside wall)'], [0.5, '6″'], [2 / 3, '8″ (outside wall)']].map(([v, n]) => `<option value="${v}"${Math.abs(v - it.width) < 0.01 ? ' selected' : ''}>${n}</option>`).join('') +
        '</select></label>' +
        (it.type === 'wall' ? `<label class="check"><input id="in-square" type="checkbox"${it.free ? '' : ' checked'}> Square corners</label>` +
          '<p class="tip">Drag a corner, and the walls next to it follow. Turn this off for angled walls.</p>' : '');
    } else if (it.type === 'curved-path') {
      const L = curveLength(it.pts, false);
      body = `<p class="muted">Length: ${Math.round(L)} ft<br>Area: ${Math.round(L * it.width)} sq ft</p>` +
        cornerField(it) +
        `<label class="field">Width (ft)<input id="in-pw" type="number" min="1" max="20" step="${SNAP}" value="${it.width}"></label>` +
        '<label class="field">Surface<select id="in-surface">' +
        Object.entries(SURFACES).map(([k, v]) => `<option value="${k}"${k === it.surface ? ' selected' : ''}>${v}</option>`).join('') +
        '</select></label>';
    } else if (resizeMode(it) === 'uniform') {
      body = sizeInput('in-w', it.type === 'planter' || it.type === 'round-table' || SPACE === 'home' ? 'Diameter' : 'Spread', it.w, def) +
        (SPACE === 'home' ? '<p class="tip" id="unit-tip">Type inches or feet: 30, 30″, or 2′ 6″.</p>' : '');
    } else if (def.resize) {
      body = '<div class="pair">' +
        sizeInput('in-w', def.sizeLabel || (def.resize === 'length' ? 'Length' : 'Width'), it.w, def) +
        (def.resize === 'both' ? sizeInput('in-h', SPACE === 'home' ? 'Depth' : 'Length', it.h, def) : '') +
        '</div>' + (SPACE === 'home' ? '<p class="tip" id="unit-tip">Type inches or feet: 30, 30″, or 2′ 6″.</p>' : '');
    }
    if (def.surfaces) {
      body = '<label class="field">Surface<select id="in-surface">' +
        Object.entries(def.surfaces).map(([k, v]) => `<option value="${k}"${k === it.surface ? ' selected' : ''}>${v}</option>`).join('') +
        '</select></label>' + body;
    }
    if (def.roofs) {
      body = '<label class="field">Roof<select id="in-roof">' +
        Object.entries(def.roofs).map(([k, v]) => `<option value="${k}"${k === it.roof ? ' selected' : ''}>${v}</option>`).join('') +
        '</select></label>' + body;
    }
    if (def.shapes) {
      body = '<label class="field">Shape<select id="in-shape">' +
        Object.entries(def.shapes).map(([k, v]) => `<option value="${k}"${k === it.shape ? ' selected' : ''}>${v}</option>`).join('') +
        '</select></label>' + body;
    }
    if (def.styles) {
      body = `<label class="field">${def.styleLabel || 'Style'}<select id="in-style">` +
        Object.entries(def.styles).map(([k, v]) => `<option value="${k}"${k === it.style ? ' selected' : ''}>${v[0]}</option>`).join('') +
        '</select></label>' +
        (def.shallow ? `<label class="check"><input id="in-shallow" type="checkbox"${it.shallow ? ' checked' : ''}> Counter depth (${def.shallow}″ deep)</label>` : '') +
        body;
    }
    if (def.fills) {
      body = '<label class="field">Fill<select id="in-fill">' +
        fillsOf(def).map(k => `<option value="${k}"${k === it.fill ? ' selected' : ''}>${FILLS[k][0]}</option>`).join('') +
        '</select></label>' +
        (def.raisable ? `<label class="check"><input id="in-raised" type="checkbox"${it.raised ? ' checked' : ''}> Raised bed</label>` : '') +
        body;
    }
    if (state.sun.on && !isShape(it)) {
      body += `<label class="field">Height (ft)<input id="in-height" type="number" min="0" max="200" step="${SNAP}" value="${heightOf(it)}"></label>`;
    }
    const tip = isShape(it)
      ? '<p class="tip">Drag a point to reshape. Click the edge to add a point. Select a point and press Delete to remove it.</p>'
      : '';
    // The lock is an icon button next to the piece name. The open shackle means the piece can move.
    const lockIcon = it.locked
      ? '<path d="M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 6 0V9"/>'
      : '<path d="M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 5.8-1"/>';
    box.innerHTML = '<div class="insp-head">' +
      `<h3 id="insp-title" tabindex="-1">${def.name}</h3>` +
      `<button id="act-lock" class="quiet icon-btn lock-btn" aria-pressed="${!!it.locked}" aria-label="Lock in place" title="${it.locked ? 'Locked. Click to unlock.' : 'Lock in place'}">` +
      `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${lockIcon}</svg></button>` +
      '<button id="act-delete" class="quiet icon-btn trash-btn" aria-label="Delete" title="Delete (Delete key)">' +
      '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">' +
      '<path d="M3.5 5.5h13M8 5.5V4h4v1.5M5.5 5.5l.8 11h7.4l.8-11M8.5 8.5v5.5M11.5 8.5v5.5"/></svg></button>' +
      `</div>${body}` +
      `<label class="field">Label<input id="in-label" type="text" maxlength="40" placeholder="${SPACE === 'home' ? 'For example: Reading corner' : it.type === 'building' ? 'For example: Garage' : 'For example: Tomatoes'}"></label>` +
      '<div class="actions">' +
      '<button id="act-rotate">Rotate 45° <kbd>R</kbd></button><button id="act-dup">Duplicate <kbd>⌘D</kbd></button></div>' +
      '<div class="layer-row" role="group" aria-labelledby="arrange-label"><span id="arrange-label">Arrange</span><div><button id="act-front">Bring forward</button><button id="act-back">Send backward</button></div></div>' +
      (it.locked ? '<p class="tip">This piece is locked. To move, resize, rotate, or delete it, click the lock next to its name.</p>'
        : `<p class="tip">Arrow keys move ${SNAP * 12} in. Shift + arrow moves 5 ft. The Delete key removes the piece.</p>` + tip);
    $('#in-label').value = it.label || '';
    if (it.locked) box.querySelectorAll('input:not(#in-label), select, #act-rotate, #act-delete').forEach(x => { x.disabled = true; });
    $('#act-lock').addEventListener('click', () => edit(i => { if (i.locked) delete i.locked; else i.locked = true; }));

    $('#in-label').addEventListener('change', e => edit(i => { i.label = e.target.value.trim(); }));
    for (const id of ['in-w', 'in-h']) {
      const input = $('#' + id);
      if (!input) continue;
      input.addEventListener('change', () => {
        const v = readSize(input);
        // Anything that is not a length puts the old size back.
        if (!Number.isFinite(v)) { renderInspector(); toast('Type a size such as 30, 30″, or 2′ 6″.'); return; }
        edit(i => {
          if (id === 'in-w') i.w = v; else i.h = v;
          if (resizeMode(i) === 'uniform') i.h = i.w;
          if (DEFS[i.type].tieH) i.h = DEFS[i.type].tieH(i.w);
          place(i, i.cx, i.cy);
        });
      });
    }
    $('#in-thick')?.addEventListener('change', e => edit(i => { i.width = +e.target.value; }));
    $('#in-pw')?.addEventListener('change', e => {
      const v = Math.min(Math.max(snap(+e.target.value || 1), 1), 20);
      edit(i => { i.width = v; });
    });
    $('#in-height')?.addEventListener('change', e => {
      const v = Math.min(Math.max(snap(+e.target.value || 0), 0), 200);
      edit(i => { i.height = v; });
    });
    $('#in-fill')?.addEventListener('change', e => edit(i => { i.fill = e.target.value; }));
    $('#in-shallow')?.addEventListener('change', e => edit(i => {
      if (e.target.checked) i.shallow = true; else delete i.shallow;
      // Keep the back edge in place, so a fridge against a wall stays against it.
      const oldH = i.h, t = (i.rot || 0) * Math.PI / 180;
      [i.w, i.h] = styleSize(DEFS[i.type], i.style, i.shallow);
      const d = (i.h - oldH) / 2;
      place(i, i.cx - Math.sin(t) * d, i.cy + Math.cos(t) * d);
    }));
    $('#in-raised')?.addEventListener('change', e => edit(i => { i.raised = e.target.checked; }));
    $('#in-square')?.addEventListener('change', e => edit(i => { if (e.target.checked) delete i.free; else i.free = true; }));
    $('#in-style')?.addEventListener('change', e => edit(i => {
      i.style = e.target.value;
      const size = !DEFS[i.type].resize && styleSize(DEFS[i.type], i.style, i.shallow);
      if (size) { [i.w, i.h] = size; place(i, i.cx, i.cy); }
    }));
    $('#in-roof')?.addEventListener('change', e => edit(i => { i.roof = e.target.value; }));
    $('#in-shape')?.addEventListener('change', e => edit(i => {
      i.shape = e.target.value;
      // A round bath mat is a typical 24 inches across, and a round coffee table 36 inches.
      if (i.type === 'bath-mat' && i.shape === 'round') { i.h = i.w = 2; place(i, i.cx, i.cy); }
      else if (i.type === 'rect-table' && i.shape === 'round') { i.h = i.w = 3; place(i, i.cx, i.cy); }
      // A round coffee table that turns oval or rectangular goes back to 48 by 30 or 48 by 24 inches.
      else if (i.type === 'rect-table' && i.w === i.h) { i.w = 4; i.h = i.shape === 'oval' ? 2.5 : 2; place(i, i.cx, i.cy); }
      else if (resizeMode(i) === 'uniform') { i.h = i.w = Math.max(i.w, i.h); place(i, i.cx, i.cy); }
      // A round bath mat that turns oval or rectangular goes back to the typical 34 by 21 inches.
      else if (i.type === 'bath-mat' && i.w === i.h) { i.w = 34 / 12; i.h = 21 / 12; place(i, i.cx, i.cy); }
      // A round rug that turns oval gets a longer side, so the change shows.
      else if (i.type === 'rug' && i.shape === 'oval' && i.w === i.h) { i.h = Math.round(i.w * 0.65 * 4) / 4; place(i, i.cx, i.cy); }
    }));
    $('#in-surface')?.addEventListener('change', e => edit(i => { i.surface = e.target.value; }));
    let cornerBefore = null;
    $('#in-corner')?.addEventListener('input', e => {
      const it = find(selected), i = selectedPt;
      if (!it || i === null) return;
      if (cornerBefore === null) cornerBefore = JSON.stringify(state.plans);
      const v = +e.target.value;
      // At the top of the slider the corner goes back to "as round as fits".
      it.pts[i] = v >= +e.target.max ? it.pts[i].slice(0, 2) : [it.pts[i][0], it.pts[i][1], v];
      $('#corner-val').textContent = fmt(v);
      updatePiece(it);
    });
    $('#in-corner')?.addEventListener('change', () => {
      if (cornerBefore !== null) { checkpoint(cornerBefore); cornerBefore = null; save(); renderToolbar(); }
    });
    $('#act-rotate').onclick = () => rotateSelected();
    $('#act-dup').onclick = () => duplicateSelected();
    $('#act-front').onclick = () => reorder(1);
    $('#act-back').onclick = () => reorder(-1);
    $('#act-delete').onclick = () => deleteSelected();
  }

  /* ---------- Edits ---------- */
  function edit(fn) {
    const it = selected && find(selected);
    if (!it) return;
    checkpoint();
    fn(it);
    save(); renderAll();
  }
  function select(id) {
    if (selected !== id) selectedPt = null;
    selected = id;
  }
  const rotateSelected = () => edit(it => {
    if (it.locked) return;
    if (isShape(it)) {
      const [cx, cy] = center(it);
      const k = Math.SQRT1_2, r2 = v => Math.round(v * 100) / 100;
      it.pts = it.pts.map(([x, y]) => [r2(cx + k * (x - cx) - k * (y - cy)), r2(cy + k * (x - cx) + k * (y - cy))]);
      place(it, cx, cy);
      return;
    }
    it.rot = (it.rot + 45) % 360;
    place(it, it.cx, it.cy);
  });
  function duplicateSelected() {
    const it = selected && find(selected);
    if (!it) return;
    checkpoint();
    const copy = JSON.parse(JSON.stringify(it));
    copy.uid = uid();
    delete copy.locked; // A copy starts free to move.
    const [cx, cy] = center(it);
    place(copy, cx + 1, cy + 1);
    floorOf().items.push(copy);
    select(copy.uid);
    save(); renderAll();
    settle(copy.uid);
  }
  // Small motion for placed and deleted pieces. It is skipped when the system asks for reduced motion.
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function settle(id) {
    const g = board.querySelector(`[data-uid="${id}"]`);
    if (!g || calm()) return;
    g.classList.remove('settle');
    void g.getBBox();
    g.classList.add('settle');
    g.addEventListener('animationend', () => g.classList.remove('settle'), { once: true });
  }
  function shrinkAway(gone) {
    const layer = board.querySelector('#pieces');
    if (!gone || !layer || calm()) return;
    gone.removeAttribute('data-uid');
    gone.classList.add('leaving');
    layer.appendChild(gone);
    setTimeout(() => gone.remove(), 300);
  }
  function deleteSelected() {
    const it = selected && find(selected);
    if (!it || it.locked) return;
    const gone = board.querySelector(`[data-uid="${it.uid}"]`)?.cloneNode(true);
    checkpoint();
    floorOf().items = floorOf().items.filter(i => i !== it);
    select(null);
    save(); renderAll();
    shrinkAway(gone);
  }
  function deletePoint() {
    const it = selected && find(selected);
    const min = it && CLOSED.has(it.type) ? 3 : 2;
    if (!it || it.locked || selectedPt === null || it.pts.length <= min) return false;
    checkpoint();
    it.pts.splice(selectedPt, 1);
    selectedPt = null;
    save(); renderAll();
    return true;
  }
  // Move an item one step in the stacking order (within its layer group).
  function reorder(dir) {
    const items = floorOf().items, i = items.findIndex(x => x.uid === selected);
    if (i < 0) return;
    const j = dir > 0 ? items.length - 1 : 0;
    if (i === j) return;
    checkpoint();
    const [it] = items.splice(i, 1);
    if (dir > 0) items.push(it); else items.unshift(it);
    save(); renderAll();
  }
  function addPiece(type, cx, cy) {
    const def = DEFS[type];
    checkpoint();
    let it;
    if (def.kind === 'shape') {
      const pts = SHAPE_POINTS[type];
      it = { uid: uid(), type, pts: pts.map(p => [...p]), label: '' };
      if (WALLS.has(type)) it.width = 0.5;
      if (type === 'curved-path') { it.width = 3; it.surface = 'gravel'; }
      if (def.fills) it.fill = 'flowers';
    } else {
      it = { uid: uid(), type, cx: 0, cy: 0, w: def.w, h: def.h, rot: 0, label: '' };
      if (def.styles) it.style = styleOf(def);
      if (def.fills) it.fill = fillsOf(def)[0];
      if (def.shapes) it.shape = Object.keys(def.shapes)[0];
      if (def.roofs) it.roof = Object.keys(def.roofs)[0];
      if (def.surfaces) it.surface = Object.keys(def.surfaces)[0];
      if (def.raisable) it.raised = false;
    }
    place(it, cx, cy);
    floorOf().items.push(it);
    select(it.uid);
    save(); renderAll();
    settle(it.uid);
  }
  // A curved path shows a radius slider for its selected middle point.
  function cornerField(it) {
    if (it.type !== 'curved-path' || selectedPt === null || selectedPt <= 0 || selectedPt >= it.pts.length - 1) {
      return it.type === 'curved-path' ? '<p class="tip">Select a middle point to set how round its corner is.</p>' : '';
    }
    const c = cornerAt(it.pts, selectedPt);
    if (!c) return '<p class="tip">This point is on a straight run, so it has no corner.</p>';
    const max = Math.floor(c.rmax * 4) / 4;
    return `<label class="field">Corner radius <output id="corner-val">${fmt(Math.min(c.r, max))}</output>` +
      `<input id="in-corner" type="range" min="0" max="${max}" step="0.25" value="${Math.min(c.r, max)}"></label>`;
  }
  // On a path, a point that is near the line of a neighbor snaps onto it, so that runs are straight and corners square.
  function alignPt(it, i, p) {
    if ((it.type !== 'curved-path' && !WALLS.has(it.type)) || squareRoom(it)) return p;
    const q = [...p];
    for (const n of [it.pts[i - 1], it.pts[i + 1]]) {
      if (!n) continue;
      if (Math.abs(q[0] - n[0]) < 0.75) q[0] = n[0];
      if (Math.abs(q[1] - n[1]) < 0.75) q[1] = n[1];
    }
    return q;
  }
  // A room with square corners: when a corner moves, each wall next to it keeps its direction,
  // so the neighbor corner follows. A room whose last point closes on its first is one ring.
  const squareRoom = it => it.type === 'wall' && !it.free;
  function movePt(it, i, p) {
    const pts = it.pts, n = pts.length, keep = pts[i].slice(2);
    if (!squareRoom(it) || n < 3) { pts[i] = [...p, ...keep]; return; }
    const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
    const ring = n > 3 && same(pts[0], pts[n - 1]);
    const twin = k => (ring && k === 0 ? n - 1 : ring && k === n - 1 ? 0 : -1);
    const put = (k, q) => { pts[k] = q; const t = twin(k); if (t >= 0) pts[t] = [...q]; };
    const old = pts[i];
    const near = [i - 1, i + 1].map(k => (ring && k < 0 ? n - 2 : ring && k > n - 1 ? 1 : k)).filter(k => k >= 0 && k < n && k !== i && k !== twin(i));
    for (const k of near) {
      const q = pts[k], flat = Math.abs(q[1] - old[1]) <= Math.abs(q[0] - old[0]);
      put(k, flat ? [q[0], p[1], ...q.slice(2)] : [p[0], q[1], ...q.slice(2)]);
    }
    put(i, [...p, ...keep]);
  }
  // Insert a point where the user clicked on the edge of a selected curved shape.
  function tryInsertPoint(it, f) {
    const closed = CLOSED.has(it.type);
    let best = null;
    for (const s of sample(it.pts, closed, 24, SQUARE.has(it.type))) {
      const d = Math.hypot(s.p[0] - f.x, s.p[1] - f.y);
      if (!best || d < best.d) best = { ...s, d };
    }
    const reach = closed ? 1 : it.width / 2 + 0.5;
    if (!best || best.d > reach) return false;
    const np = clampPt(best.p[0], best.p[1]);
    if (it.pts.some(p => p[0] === np[0] && p[1] === np[1])) return false;
    checkpoint();
    it.pts.splice(best.seg + 1, 0, np);
    selectedPt = best.seg + 1;
    save(); renderAll();
    return true;
  }

  /* ---------- Pointer handling ---------- */
  // Point north toward the pointer, seen from the center of the compass.
  function setNorthFrom(e) {
    const f = toFeet(e), [cx, cy] = compassCenter();
    const deg = Math.atan2(f.x * PX - cx, -(f.y * PX - cy)) * 180 / Math.PI;
    const north = ((Math.round(deg / 15) * 15) % 360 + 360) % 360;
    if (north !== state.sun.north) sunSet({ north });
  }
  function toFeet(e) {
    const pt = board.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(board.getScreenCTM().inverse());
    return { x: (p.x - M.l) / PX, y: (p.y - M.t) / PX };
  }
  const screenPxPerFoot = () => board.getScreenCTM().a * PX;

  let drag = null;

  board.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (e.target.closest('.compass-dial')) {
      drag = { mode: 'compass' };
      setNorthFrom(e);
      e.preventDefault();
      return;
    }
    const ptHandle = e.target.closest('[data-pt]');
    const handle = e.target.closest('[data-handle]');
    const g = e.target.closest('.piece');
    const before = JSON.stringify(state.plans);
    if (ptHandle && selected) {
      selectedPt = +ptHandle.dataset.pt;
      drag = { mode: 'point', it: find(selected), i: selectedPt, before, moved: false };
      renderSelection();
    } else if (handle && selected) {
      drag = { mode: 'resize', it: find(selected), before, moved: false };
    } else if (g) {
      const it = find(g.dataset.uid);
      const wasSelected = selected === it.uid;
      select(it.uid);
      selectedPt = null;
      if (it.locked) { renderSelection(); renderInspector(); e.preventDefault(); return; }
      const f = toFeet(e);
      drag = isShape(it)
        ? { mode: 'shape', it, start: f, from: it.pts.map(p => [...p]), before, moved: false, wasSelected }
        : { mode: 'move', it, dx: f.x - it.cx, dy: f.y - it.cy, before, moved: false };
      g.classList.add('dragging');
      renderSelection(); renderInspector();
    } else {
      select(null);
      renderSelection(); renderInspector();
      return;
    }
    board.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  board.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.mode === 'compass') { setNorthFrom(e); return; }
    const f = toFeet(e), it = drag.it;
    if (drag.mode === 'move') {
      const ox = it.cx, oy = it.cy;
      place(it, f.x - drag.dx, f.y - drag.dy);
      if (ox !== it.cx || oy !== it.cy) { drag.moved = true; updatePiece(it); }
    } else if (drag.mode === 'resize') {
      const ow = it.w, oh = it.h;
      resizeTo(it, f.x, f.y);
      if (ow !== it.w || oh !== it.h) { drag.moved = true; updatePiece(it, true); }
    } else if (drag.mode === 'shape') {
      const dx = snap(f.x - drag.start.x), dy = snap(f.y - drag.start.y);
      if (!dx && !dy && !drag.moved) return;
      shiftShape(it, dx, dy, drag.from);
      drag.moved = true;
      updatePiece(it);
    } else if (drag.mode === 'point') {
      const np = alignPt(it, drag.i, clampPt(f.x, f.y)), old = it.pts[drag.i];
      if (np[0] !== old[0] || np[1] !== old[1]) { movePt(it, drag.i, np); drag.moved = true; updatePiece(it); }
    }
  });

  function endDrag(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    board.querySelectorAll('.dragging').forEach(n => n.classList.remove('dragging'));
    if (d.moved) { checkpoint(d.before); save(); if (d.mode === 'move') settle(d.it.uid); }
    else if (d.mode === 'shape' && d.wasSelected && e && e.type === 'pointerup') {
      if (tryInsertPoint(d.it, toFeet(e))) return;
    }
    if (d.mode === 'resize') renderBoard();
    renderInspector(); renderToolbar();
  }
  board.addEventListener('pointerup', endDrag);
  board.addEventListener('pointercancel', endDrag);

  // Drag from the library onto the board. A click without movement adds to the middle.
  let libDrag = null;
  $('#categories').addEventListener('pointerdown', e => {
    const card = e.target.closest('.card');
    if (!card || e.button !== 0) return;
    libDrag = { type: card.dataset.type, x: e.clientX, y: e.clientY, ghost: null };
    e.preventDefault();
  });
  window.addEventListener('pointermove', e => {
    if (!libDrag) return;
    if (!libDrag.ghost && Math.hypot(e.clientX - libDrag.x, e.clientY - libDrag.y) > 5) {
      const def = DEFS[libDrag.type], s = screenPxPerFoot();
      let w = def.w, h = def.h;
      if (def.kind === 'shape') {
        const b = ptsBox(SHAPE_POINTS[def.id]), pad = CLOSED.has(def.id) ? 0.3 : 1.8;
        w = b.x1 - b.x0 + 2 * pad; h = b.y1 - b.y0 + 2 * pad;
      }
      const img = document.createElement('img');
      img.className = 'ghost';
      img.src = hrefFor(def.id, def.w, def.h);
      img.style.width = `${w * s}px`;
      img.style.height = `${h * s}px`;
      document.body.appendChild(img);
      libDrag.ghost = img;
      libDrag.half = [w * s / 2, h * s / 2];
    }
    if (libDrag.ghost) {
      libDrag.ghost.style.transform = `translate(${e.clientX - libDrag.half[0]}px, ${e.clientY - libDrag.half[1]}px)`;
    }
  });
  window.addEventListener('pointerup', e => {
    if (!libDrag) return;
    const { type, ghost } = libDrag;
    libDrag = null;
    if (ghost) {
      ghost.remove();
      const r = board.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        const f = toFeet(e);
        addPiece(type, f.x, f.y);
      }
    } else {
      addPiece(type, plan().w / 2, plan().h / 2);
    }
  });
  // Keyboard users: Enter or Space on a card adds it to the middle.
  $('#categories').addEventListener('keydown', e => {
    const card = e.target.closest('.card');
    if (card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      addPiece(card.dataset.type, plan().w / 2, plan().h / 2);
      // Move to the new piece's details, so the next Tab reaches its settings.
      $('#insp-title').focus();
    }
  });

  /* ---------- Keyboard ---------- */
  document.addEventListener('keydown', e => {
    if (e.target.matches && e.target.matches('input, textarea, select')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    const it = selected && find(selected);
    if (!it) return;
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selectedPt !== null) deletePoint(); else deleteSelected();
      return;
    }
    if (e.key === 'Escape') {
      if (document.querySelector('details.menu[open]')) return; // Escape closes the menu first.
      if (selectedPt !== null) selectedPt = null; else select(null);
      renderSelection(); renderInspector();
      return;
    }
    if (!mod && e.key.toLowerCase() === 'r') { rotateSelected(); return; }
    const step = e.shiftKey ? 5 : SNAP;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      if (it.locked) return;
      const [mx, my] = moves[e.key];
      edit(i => {
        if (isShape(i) && selectedPt !== null) movePt(i, selectedPt, clampPt(i.pts[selectedPt][0] + mx, i.pts[selectedPt][1] + my));
        else { const [cx, cy] = center(i); place(i, cx + mx, cy + my); }
      });
    }
  });

  /* ---------- Toolbar ---------- */
  function renderToolbar() {
    document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.plan === state.active)));
    const other = state.active === 'A' ? 'B' : 'A';
    $('#copy').textContent = `Copy to Plan ${other}`;
    // With no trees in the plan, the button has nothing to do.
    const hasTrees = floorOf().items.some(i => DEFS[i.type].bigTree), faded = hasTrees && state.fadeTrees;
    $('#trees').disabled = !hasTrees;
    $('#trees').setAttribute('aria-pressed', String(faded));

    $('#sun').setAttribute('aria-pressed', String(state.sun.on));
    renderFloors();
    $('#undo').disabled = !undoStack.length;
    $('#redo').disabled = !redoStack.length;
    $('#clear').disabled = !allItems(plan()).length;
    const p = plan();
  }

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    state.active = t.dataset.plan;
    select(null);
    save(); renderAll();
  }));
  $('#undo').onclick = undo;
  $('#redo').onclick = redo;
  $('#trees').onclick = () => {
    state.fadeTrees = !state.fadeTrees;
    if (state.fadeTrees && selected && DEFS[find(selected)?.type]?.bigTree) select(null);
    save(); renderAll();
  };
  $('#sun').onclick = () => {
    state.sun.on = !state.sun.on;
    save(); renderAll();
  };
  const sunSet = (patch, store = true) => {
    Object.assign(state.sun, patch);
    if (store) save();
    renderShadows();
  };
  $('#sun-time').addEventListener('input', e => { stopPlay(); sunSet({ minutes: +e.target.value }); });
  $('#sun-north').addEventListener('input', e => sunSet({ north: +e.target.value }));
  $('#sun-lat').addEventListener('change', e => {
    const v = Math.min(Math.max(Math.round((+e.target.value || 0) * 10) / 10, -66), 66);
    sunSet({ lat: v });
  });
  $('#sun-date').addEventListener('change', e => { if (e.target.value) sunSet({ date: e.target.value.slice(5) }); });
  document.querySelectorAll('[data-season]').forEach(b => b.addEventListener('click', () => sunSet({ date: b.dataset.season })));
  // If the browser does not share a location, offer a ZIP code field. The ZIP code stays in this browser.
  const askZip = msg => {
    $('.sun-setup').open = true;
    $('#sun-zip-wrap').hidden = false;
    $('#sun-zip-note').textContent = msg;
    $('#sun-zip').focus();
  };
  $('#sun-locate').onclick = () => {
    if (!navigator.geolocation) { askZip('This browser cannot share a location. Type your ZIP code instead.'); return; }
    navigator.geolocation.getCurrentPosition(
      pos => { $('#sun-zip-wrap').hidden = true; sunSet({ lat: Math.round(pos.coords.latitude * 10) / 10 }); },
      () => askZip('Location is off. Type your ZIP code instead.'),
      { maximumAge: 864e5, timeout: 10000 });
  };
  $('#sun-zip').addEventListener('input', e => {
    const zip = e.target.value.replace(/\D/g, '').slice(0, 5);
    if (zip !== e.target.value) e.target.value = zip;
    if (zip.length < 5) return;
    const lat = window.ZIP_LAT(zip);
    if (lat === null) { $('#sun-zip-note').textContent = 'That ZIP code is not in the list. Type your latitude instead.'; return; }
    sunSet({ lat });
    $('#sun-zip-note').textContent = `Latitude set to ${lat}° for ${zip}.`;
  });
  let playFrame = null;
  function stopPlay() {
    if (playFrame) cancelAnimationFrame(playFrame);
    playFrame = null;
    $('#sun-play').textContent = 'Play day';
    save();
  }
  $('#sun-play').onclick = () => {
    if (playFrame) { stopPlay(); return; }
    const min = +$('#sun-time').min, max = +$('#sun-time').max;
    if (state.sun.minutes >= max) state.sun.minutes = min;
    $('#sun-play').textContent = 'Pause';
    let last = performance.now();
    const step = now => {
      // One day plays in about 12 seconds.
      const m = state.sun.minutes + (now - last) * (max - min) / 12000;
      last = now;
      if (m >= max) { sunSet({ minutes: max }, false); stopPlay(); return; }
      sunSet({ minutes: m }, false);
      playFrame = requestAnimationFrame(step);
    };
    playFrame = requestAnimationFrame(step);
  };
  $('#copy').onclick = () => {
    const other = state.active === 'A' ? 'B' : 'A';
    if (allItems(state.plans[other]).length && !confirm(`Replace Plan ${other} with a copy of Plan ${state.active}? You can undo this.`)) return;
    checkpoint();
    state.plans[other] = JSON.parse(JSON.stringify(plan()));
    state.active = other;
    select(null);
    save(); renderAll();
    toast(`Planted a copy in Plan ${other}. 🌱`);
  };
  /* ---------- Floors (Home only) ---------- */
  // Floor controls sit above the board: a pill for each floor, from the highest on the left to the lowest.
  // The open floor's pill opens a menu of its actions. The + menu adds a floor. Drag a pill to move the floor.
  // A plan with one floor shows only its name and "Add a floor".
  function renderFloors() {
    const bar = $('#floor-bar'), ghost = $('#floor-ghost');
    bar.hidden = SPACE !== 'home';
    ghost.hidden = bar.hidden;
    if (bar.hidden) return;
    const p = plan(), solo = p.floors.length === 1;
    closeFloorMenu(false);
    // One floor: only its name and "Add a floor". The pills, the menu, and the switch come with the second floor.
    $('#floor-solo').textContent = solo ? floorOf(p).name : '';
    $('#floors').hidden = solo;
    $('#floors').innerHTML = solo ? '' : p.floors.map((f, k) => k === p.floor
      ? `<button type="button" class="floor-pill" data-floor="${k}" aria-pressed="true" aria-haspopup="menu" aria-expanded="false" title="Actions for this floor. Drag to move it up or down.">${esc(f.name)}<span class="caret" aria-hidden="true"></span></button>`
      : `<button type="button" class="floor-pill" data-floor="${k}" aria-pressed="false" title="Open this floor. Drag to move it up or down.">${esc(f.name)}</button>`).reverse().join('');
    const add = $('#floor-add-btn');
    add.textContent = solo ? '+ Add a floor' : '+';
    if (solo) add.removeAttribute('aria-label'); else add.setAttribute('aria-label', 'Add a floor');
    $('#floor-walls').hidden = !floorOf(p).items.some(i => STACKS.has(i.type)); // Nothing structural to copy.
    $('#floor-walls').title = `Walls, windows, and stairs of “${floorOf(p).name}”. The new floor goes on top.`;
    $('#floor-below').textContent = p.floors.some(f => f.name === 'Basement') ? 'Add a floor at the bottom' : 'Add a basement';
    ghost.hidden = solo;
    // The button names what a click does. It is off when there is nothing below to show.
    const below = p.floors[p.floor - 1], shown = state.showBelow !== false;
    ghost.disabled = !below || !below.items.length;
    ghost.title = !below ? 'The lowest floor has no floor below it.'
      : !below.items.length ? `“${below.name}” is empty, so there is nothing to show.`
      : `${shown ? 'Hide' : 'Show'} “${below.name}”, faded, under this floor.`;
    ghost.innerHTML = `${shown ? EYE_OFF : EYE}<span>${shown ? 'Hide' : 'Show'} floor below</span>`;
  }
  // Eye icons for the show and hide button of the floor below.
  const EYE = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10Z"/><circle cx="10" cy="10" r="2.6"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10Z"/><circle cx="10" cy="10" r="2.6"/><path d="M3 3l14 14"/></svg>';
  // The open floor's menu sits under its pill. The + menu holds every way to add a floor.
  function openFloorMenu() {
    const pill = $(`.floor-pill[data-floor="${plan().floor}"]`), pop = $('#floor-pop');
    if (!pill) return;
    $('#floor-delete').disabled = plan().floors.length < 2;
    $('#floor-clear').disabled = !floorOf().items.length;
    pop.style.left = `${pill.offsetLeft + pill.parentElement.offsetLeft}px`;
    pop.hidden = false;
    pill.setAttribute('aria-expanded', 'true');
    pop.querySelector('button:not(:disabled)')?.focus();
  }
  function closeFloorMenu(refocus) {
    const pop = $('#floor-pop');
    if (pop.hidden) return;
    pop.hidden = true;
    const pill = $(`.floor-pill[data-floor="${plan().floor}"]`);
    pill?.setAttribute('aria-expanded', 'false');
    if (refocus) pill?.focus();
  }
  const toggleFloorMenu = () => $('#floor-pop').hidden ? openFloorMenu() : closeFloorMenu(true);
  function goFloor(k) {
    plan().floor = k;
    select(null);
    save(); renderAll();
  }
  // A new floor above is named by its number: 2nd floor, 3rd floor, and so on. Floors below the main floor do not count.
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  function upperName(p) {
    const names = new Set(p.floors.map(f => f.name));
    const below = p.floors.filter(f => /basement|lower/i.test(f.name)).length;
    let n = p.floors.length - below + 1;
    while (names.has(`${ordinal(n)} floor`)) n++;
    return `${ordinal(n)} floor`;
  }
  const roomFull = p => { if (p.floors.length < 12) return false; toast('A plan can have up to 12 floors.'); return true; };
  // The pieces that usually stack from floor to floor. Doors, openings, and furniture stay behind.
  const STACKS = new Set(['wall', 'wall-run', 'window', 'stairs']);
  function floorFromWalls() {
    const p = plan(), f = floorOf(p);
    if (roomFull(p)) return;
    const items = JSON.parse(JSON.stringify(f.items.filter(i => STACKS.has(i.type)))).map(i => ({ ...i, uid: uid() }));
    checkpoint();
    const name = upperName(p);
    p.floors.push({ name, items });
    p.floor = p.floors.length - 1;
    select(null);
    save(); renderAll();
    toast(items.length
      ? `“${name}” starts with the walls, windows, and stairs of “${f.name}”.`
      : `“${name}” is empty, because “${f.name}” has no walls, windows, or stairs.`);
  }
  function addFloor(below) {
    const p = plan(), names = new Set(p.floors.map(f => f.name));
    if (roomFull(p)) return;
    let name = below ? (names.has('Basement') ? 'Lower floor' : 'Basement') : upperName(p);
    if (names.has(name)) name = `Floor ${p.floors.length + 1}`;
    checkpoint();
    const at = below ? 0 : p.floors.length;
    p.floors.splice(at, 0, { name, items: [] });
    p.floor = at;
    select(null);
    save(); renderAll();
    toast(below ? `Added “${name}” at the bottom.` : `Added “${name}” on top. The floor below shows faded, so you can line up walls and stairs.`);
  }
  function deleteFloor() {
    const p = plan(), f = floorOf(p), n = f.items.length;
    if (p.floors.length < 2) return;
    if (n && !confirm(`Delete “${f.name}” and its ${n} piece${n === 1 ? '' : 's'}? You can undo this.`)) return;
    checkpoint();
    p.floors.splice(p.floor, 1);
    p.floor = Math.max(0, p.floor - 1);
    soloMain(p);
    select(null);
    save(); renderAll();
    toast(`Deleted “${f.name}”. Press Undo to bring it back.`);
  }
  // Rename in place: the pill turns into a text field. Enter or a click elsewhere keeps the name. Escape cancels.
  function renameFloor() {
    const p = plan(), pill = $(`.floor-pill[data-floor="${p.floor}"]`);
    if (!pill) return;
    const input = document.createElement('input');
    input.className = 'floor-name';
    input.value = floorOf(p).name;
    input.maxLength = 24;
    input.setAttribute('aria-label', 'Floor name');
    input.style.width = `${Math.max(80, pill.offsetWidth + 16)}px`;
    pill.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = keep => {
      if (done) return;
      done = true;
      const name = input.value.trim().slice(0, 24);
      if (keep && name && name !== floorOf(p).name) { checkpoint(); floorOf(p).name = name; save(); }
      renderToolbar();
      $(`.floor-pill[data-floor="${p.floor}"]`)?.focus();
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }
  // Move a floor from one place to another in the list (lowest first). The open floor stays open.
  function moveFloor(from, to) {
    const p = plan();
    if (to === from || to < 0 || to >= p.floors.length) return;
    checkpoint();
    const open = p.floors[p.floor], [f] = p.floors.splice(from, 1);
    p.floors.splice(to, 0, f);
    p.floor = p.floors.indexOf(open);
    save(); renderAll();
    $(`.floor-pill[data-floor="${to}"]`)?.focus();
  }

  // Drag a pill left (higher) or right (lower). A press without a drag opens the floor, or opens the menu of the open floor.
  let floorDrag = null;
  $('#floors').addEventListener('pointerdown', e => {
    const pill = e.target.closest('.floor-pill');
    if (!pill || e.button !== 0) return;
    floorDrag = { pill, k: +pill.dataset.floor, x: e.clientX, moved: false };
    pill.setPointerCapture(e.pointerId);
  });
  $('#floors').addEventListener('pointermove', e => {
    if (!floorDrag) return;
    const dx = e.clientX - floorDrag.x;
    if (!floorDrag.moved && Math.abs(dx) < 5) return;
    floorDrag.moved = true;
    floorDrag.pill.classList.add('dragging');
    floorDrag.pill.style.transform = `translateX(${dx}px)`;
  });
  $('#floors').addEventListener('pointerup', e => {
    if (!floorDrag) return;
    const { pill, k, moved } = floorDrag;
    floorDrag = null;
    if (!moved) {
      if (k === plan().floor) toggleFloorMenu(); else goFloor(k);
      return;
    }
    // The drop place is the pill whose middle is nearest to the pointer. Pills show the highest floor first.
    pill.style.transform = '';
    const pills = [...$('#floors').querySelectorAll('.floor-pill')];
    let best = pill, d = Infinity;
    for (const q of pills) {
      const r = q.getBoundingClientRect(), dist = Math.abs(e.clientX - (r.left + r.width / 2));
      if (dist < d) { d = dist; best = q; }
    }
    pill.classList.remove('dragging');
    moveFloor(k, +best.dataset.floor);
  });
  $('#floors').addEventListener('pointercancel', () => { if (floorDrag) { floorDrag.pill.style.transform = ''; floorDrag.pill.classList.remove('dragging'); floorDrag = null; } });
  // Keyboard: Enter or Space opens or renames, the same as a click. Alt with an arrow key moves the floor.
  $('#floors').addEventListener('keydown', e => {
    const pill = e.target.closest('.floor-pill');
    if (!pill) return;
    const k = +pill.dataset.floor;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (k === plan().floor) toggleFloorMenu(); else goFloor(k); }
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); moveFloor(k, k + (e.key === 'ArrowLeft' ? 1 : -1)); }
  });
  $('#floor-top').onclick = () => addFloor(false);
  $('#floor-below').onclick = () => addFloor(true);
  $('#floor-rename').onclick = () => { closeFloorMenu(false); renameFloor(); };
  $('#floor-walls').onclick = floorFromWalls;
  $('#floor-clear').onclick = () => { closeFloorMenu(true); clearFloor(); };
  $('#floor-delete').onclick = () => { closeFloorMenu(false); deleteFloor(); };
  $('#floor-pop').addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFloorMenu(true); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const items = [...$('#floor-pop').querySelectorAll('button:not(:disabled)')], i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    }
  });
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#floor-pop') && !e.target.closest('.floor-pill[aria-haspopup]')) closeFloorMenu(false);
  });
  $('#floor-ghost').onclick = () => {
    state.showBelow = state.showBelow === false;
    save(); renderToolbar(); renderBoard();
  };

  function clearFloor() {
    if (!floorOf().items.length) return;
    const where = plan().floors.length > 1 ? `${floorOf().name} of Plan ${state.active}` : `Plan ${state.active}`;
    if (!confirm(`Remove every piece from ${where}? You can undo this.`)) return;
    checkpoint();
    floorOf().items = [];
    select(null);
    save(); renderAll();
    toast(plan().floors.length > 1 ? `${floorOf().name} is empty again. Press Undo to bring it back.` : `Plan ${state.active} is fresh soil again. Press Undo to bring it back.`);
  }
  // Clear plan removes every piece on every floor. The floors, their names, and the plan size stay.
  function clearPlan() {
    const p = plan(), n = p.floors.length;
    if (!allItems(p).length) return;
    const where = n > 2 ? `all ${n} floors of Plan ${state.active}` : n === 2 ? `both floors of Plan ${state.active}` : `Plan ${state.active}`;
    if (!confirm(`Remove every piece from ${where}? You can undo this.`)) return;
    checkpoint();
    p.floors.forEach(f => { f.items = []; });
    select(null);
    save(); renderAll();
    toast(`Plan ${state.active} is ${SPACE === 'garden' ? 'fresh soil' : 'empty'} again. Press Undo to bring it back.`);
  }
  $('#clear').onclick = clearPlan;

  // Menus in the toolbar close after a choice, on a click outside, or with Escape.
  const menus = [...document.querySelectorAll('details.menu')];
  menus.forEach(m => m.querySelectorAll('.menu-list button').forEach(b => b.addEventListener('click', () => { m.open = false; })));
  document.addEventListener('click', e => menus.forEach(m => { if (!m.contains(e.target)) m.open = false; }));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = menus.find(m => m.open);
    if (open) { open.open = false; open.querySelector('summary').focus(); }
  });

  // Export PNG: inline the piece art so the image is self-contained.
  const svgCache = {};
  $('#png').onclick = async () => {
    boardMode = 'light'; renderBoard();
    const clone = board.cloneNode(true);
    boardMode = null; renderBoard();
    clone.querySelector('#selection')?.remove();
    clone.querySelector('.floor-below')?.remove();
    clone.querySelector('.empty-hint')?.remove();
    if (state.fadeTrees) clone.querySelectorAll('.big-tree').forEach(n => n.setAttribute('opacity', '0.22'));
    for (const img of clone.querySelectorAll('image')) {
      const href = img.getAttribute('href');
      if (href.startsWith('data:')) continue;
      if (!svgCache[href]) svgCache[href] = await (await fetch(href)).text();
      img.setAttribute('href', dataUri(svgCache[href]));
    }
    clone.querySelectorAll('.piece-label').forEach(t => {
      t.setAttribute('style', 'font: 600 13px Inter, sans-serif; fill: #243c32; paint-order: stroke; stroke: #faf7ee; stroke-width: 4px');
    });
    const [vw, vh] = boardSize(), scale = 2;
    clone.setAttribute('width', vw * scale);
    clone.setAttribute('height', vh * scale);
    const img = new Image();
    img.src = dataUri(new XMLSerializer().serializeToString(clone));
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = vw * scale; canvas.height = vh * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#faf7ee';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    canvas.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `good-measure-${SPACE}-plan-${state.active.toLowerCase()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  };

  // Print at true scale: 1 ft = 1/4 inch.
  window.addEventListener('beforeprint', () => {
    boardMode = 'light'; renderBoard();
    const [vw, vh] = boardSize();
    board.style.width = `${vw / PX / 4}in`;
    board.style.height = `${vh / PX / 4}in`;
  });
  window.addEventListener('afterprint', () => { board.style.width = ''; board.style.height = ''; boardMode = null; renderBoard(); });
  // Print the board alone. "scale" prints at ¼″ = 1′ (24 CSS px per foot is 0.25 in). "fit" fills the page.
  // The page turns to landscape for a wide plan and to portrait for a tall one.
  function printBoard(mode) {
    const [vw, vh] = boardSize();
    let page = $('#page-style');
    if (!page) { page = document.createElement('style'); page.id = 'page-style'; document.head.appendChild(page); }
    page.textContent = `@page { size: ${vw >= vh ? 'landscape' : 'portrait'}; margin: .4in; }`;
    document.body.classList.add('print-' + mode);
    board.style.setProperty('--print-w', `${vw}px`);
    const done = () => { document.body.classList.remove('print-scale', 'print-fit'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }
  $('#print').onclick = () => {
    const [vw, vh] = boardSize();
    alert(`At ¼″ = 1′, this plan prints ${(vw / PX / 4).toFixed(1)} × ${(vh / PX / 4).toFixed(1)} in. In the print dialog, set the scale to 100%. Use larger paper if the plan does not fit.`);
    printBoard('scale');
  };
  $('#print-fit').onclick = () => printBoard('fit');

  /* ---------- Share links ---------- */
  // The plan travels in the URL fragment (after #), which browsers never send to the server.
  const toB64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fromB64Url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  // The saved form of a plan. A plan with one floor keeps the older form with one list of items, so older copies of the app can open it.
  function planFields(p) {
    const strip = items => items.map(({ uid: _u, ...rest }) => rest);
    return p.floors.length > 1
      ? { w: p.w, h: p.h, floors: p.floors.map(f => ({ name: f.name, items: strip(f.items) })) }
      : { w: p.w, h: p.h, items: strip(p.floors[0].items) };
  }
  async function encodePlan(p) {
    const json = JSON.stringify({ v: 1, ...planFields(p) });
    return toB64Url(await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw')));
  }
  async function decodePlan(s) {
    const json = new TextDecoder().decode(await pipe(fromB64Url(s), new DecompressionStream('deflate-raw')));
    return cleanPlan(JSON.parse(json));
  }
  // Check plan data from a link, a file, or a template. Unknown fields are dropped and numbers are clamped.
  function cleanPlan(d) {
    if (!(d && d.v === 1 && (Array.isArray(d.items) || Array.isArray(d.floors)))) throw new Error('Not a plan');
    const w = Math.min(Math.max(Math.round(+d.w) || 44, 5), 200), h = Math.min(Math.max(Math.round(+d.h) || 30, 5), 200);
    // Rebuild each item from known fields only, with numbers checked.
    const num = (v, lo, hi, dflt) => (Number.isFinite(+v) ? Math.min(Math.max(+v, lo), hi) : dflt);
    // A plan file has one list of items, or a list of floors that each have one.
    const floorsIn = Array.isArray(d.floors) ? d.floors.filter(f => f && Array.isArray(f.items)).slice(0, 12) : [{ name: MAIN_FLOOR, items: d.items }];
    if (!floorsIn.length) throw new Error('Not a plan');
    const floors = floorsIn.map(f => ({ name: String(f.name || MAIN_FLOOR).slice(0, 24), items: cleanItems(f.items) }));
    return { w, h, floors, floor: 0 };
    function cleanItems(list) {
    const items = [];
    for (const raw of list.slice(0, 500)) {
      const i = migrate(raw);
      const def = i && DEFS[i.type];
      if (!def) continue;
      const base = { uid: uid(), type: i.type, label: String(i.label || '').slice(0, 40) };
      if (def.kind === 'shape') {
        if (!Array.isArray(i.pts)) continue;
        const pts = i.pts.filter(p => Array.isArray(p)).slice(0, 200).map(p => typeof p[2] === 'number' && i.type === 'curved-path' ? [num(p[0], 0, w, 0), num(p[1], 0, h, 0), num(p[2], 0, 100, 0)] : [num(p[0], 0, w, 0), num(p[1], 0, h, 0)]);
        if (pts.length < (CLOSED.has(i.type) ? 3 : 2)) continue;
        Object.assign(base, { pts });
        if (WALLS.has(i.type)) base.width = num(i.width, 0.25, 2, 0.5);
        if (i.type === 'wall' && i.free === true) base.free = true;
        if (i.type === 'curved-path') Object.assign(base, { width: num(i.width, 1, 20, 3), surface: SURFACES[i.surface] ? i.surface : 'gravel' });
        if (def.fills) base.fill = FILLS[i.fill] ? i.fill : 'flowers';
      } else {
        const rot = [0, 45, 90, 135, 180, 225, 270, 315].includes(+i.rot) ? +i.rot : 0;
        Object.assign(base, {
          cx: num(i.cx, 0, w, w / 2), cy: num(i.cy, 0, h, h / 2), rot,
          w: def.resize ? num(i.w, 1, 200, def.w) : def.w,
          h: def.resize === 'both' ? num(i.h, 1, 200, def.h) : def.h,
        });
        if (def.styles) base.style = styleOf(def, i.style);
        if (def.fills) base.fill = fillFor(def, i.fill);
        if (def.shapes) base.shape = def.shapes[i.shape] ? i.shape : Object.keys(def.shapes)[0];
        if (def.roofs) base.roof = def.roofs[i.roof] ? i.roof : Object.keys(def.roofs)[0];
        if (def.surfaces) base.surface = def.surfaces[i.surface] ? i.surface : Object.keys(def.surfaces)[0];
        if (resizeMode(base) === 'uniform') base.h = base.w;
        if (def.shallow && i.shallow === true) base.shallow = true;
        const size = !def.resize && styleSize(def, base.style, base.shallow);
        if (size) [base.w, base.h] = size;
        if (def.raisable) base.raised = i.raised === true;
        if (i.height !== undefined && Number.isFinite(+i.height)) base.height = num(i.height, 0, 200, 0);
      }
      if (i.locked === true) base.locked = true;
      items.push(base);
    }
    return items;
    }
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, 3500);
  }

  $('#share').onclick = async () => {
    if (!allItems().length) { toast('Plant a few pieces before you share this plan.'); return; }
    const url = `${location.origin}${location.pathname}${location.search}#plan=${await encodePlan(plan())}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Garden plan', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast(`Seeds packed: the link to Plan ${state.active} is copied. Paste it in a text or email. Changes you make later are not in this link.`);
    } catch {
      window.prompt('Copy this link:', url);
    }
  };

  let incoming = null;
  async function checkSharedLink() {
    const m = location.hash.match(/^#plan=([A-Za-z0-9_-]+)$/);
    if (!m) return;
    try {
      incoming = await decodePlan(m[1]);
    } catch {
      toast('This share link is damaged or incomplete. Ask for a new link.');
      history.replaceState(null, '', location.pathname + location.search);
      return;
    }
    offerPlan(incoming, 'Someone shared a garden plan with you.', 'The shared plan is now growing in Plan {p}. 🌱');
  }
  // Open a plan into the current board. If the board has pieces, warn first, because they are replaced.
  let incomingDone = '';
  function applyIncoming() {
    const into = state.active;
    checkpoint();
    state.plans[into] = incoming;
    select(null);
    save(); renderAll();
    toast(incomingDone.replace('{p}', into) + (incomingHad ? ' Press Undo to bring back what was there.' : ''));
  }
  let incomingHad = 0;
  function closeIncoming() {
    incoming = null;
    $('#shared-banner').hidden = true;
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }
  function offerPlan(data, title, done) {
    incoming = data;
    incomingDone = done;
    incomingHad = allItems().length;
    if (!incomingHad) { applyIncoming(); closeIncoming(); return; }
    const n = incomingHad;
    $('#shared-title').textContent = title;
    $('#shared-info').textContent = `It replaces the ${n} piece${n === 1 ? '' : 's'} on Plan ${state.active}. You can undo this.`;
    $('#shared-replace').textContent = `Replace Plan ${state.active}`;
    $('#shared-banner').hidden = false;
    $('#shared-replace').focus();
  }
  $('#shared-banner').addEventListener('click', e => {
    const into = e.target.closest('[data-into]');
    if (!into && e.target.id !== 'shared-dismiss') return;
    if (into && incoming) applyIncoming();
    closeIncoming();
  });
  window.addEventListener('hashchange', checkSharedLink);

  /* ---------- Plan files and templates ---------- */
  // A plan file is the plan as JSON. A template is the same data with a name, kept in this browser.
  const TEMPLATE_KEY = SPACE === 'home' ? 'good-measure-home-templates' : 'garden-planner-templates';
  const planData = (p, kind, name) => ({ app: 'good-measure', space: SPACE, kind, v: 1, ...(name ? { name } : {}), ...planFields(p) });
  const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plan';
  function downloadJson(name, data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function loadTemplates() {
    try { const t = JSON.parse(localStorage.getItem(TEMPLATE_KEY)); return Array.isArray(t) ? t : []; } catch { return []; }
  }
  function saveTemplates(list) {
    try { localStorage.setItem(TEMPLATE_KEY, JSON.stringify(list)); return true; } catch { return false; }
  }
  function addTemplate(name, p) {
    const list = loadTemplates();
    list.unshift({ id: uid(), ...planData(p, 'template', name) });
    if (!saveTemplates(list)) { toast('This browser is out of space for templates. Download one and delete it here to make room.'); return false; }
    renderTemplates();
    return true;
  }
  function esc(t) { return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  const ICON_DOWN = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5v9M6 9l4 4 4-4M4 16.5h12"/></svg>';
  const ICON_X = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>';
  function renderTemplates() {
    const list = loadTemplates();
    $('#template-list').innerHTML = list.length
      ? list.map(t => `<div class="tpl-row"><button class="tpl-use" data-tpl-use="${t.id}">${esc(t.name)}</button>` +
        `<button class="tpl-icon" data-tpl-dl="${t.id}" aria-label="Download ${esc(t.name)}" title="Download">${ICON_DOWN}</button>` +
        `<button class="tpl-icon" data-tpl-del="${t.id}" aria-label="Delete ${esc(t.name)}" title="Delete">${ICON_X}</button></div>`).join('')
      : '';
    // The section shows only when there is a template to start from.
    $('#template-label').hidden = !list.length;
  }
  const fileMenu = $('#file-menu');
  $('#save-file').onclick = () => {
    downloadJson(`good-measure-${SPACE}-plan-${state.active.toLowerCase()}.json`, planData(plan(), 'plan'));
    toast(`Plan ${state.active} is saved as a file. Open it later from File > Open file.`);
  };
  $('#open-file').onclick = () => $('#file-input').click();
  $('#file-input').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let d, data;
    try {
      d = JSON.parse(await file.text());
      if (d && d.app === 'good-measure' && (d.space || 'garden') !== SPACE) {
        const other = (d.space || 'garden') === 'home' ? 'Home' : 'Garden';
        toast(`This is a ${other} plan. Switch to ${other} at the top of the page, then open the file there.`);
        return;
      }
      data = cleanPlan(d);
    } catch {
      toast('This file is not a Good Measure plan. Choose a .json file that you downloaded from File > Download file.');
      return;
    }
    if (d.kind === 'template') {
      const name = String(d.name || file.name.replace(/\.json$/i, '')).slice(0, 40);
      if (addTemplate(name, data)) toast(`The template “${name}” is saved in File > New from template.`);
      offerPlan(data, `Start a plan from the template “${name}”.`, `Plan {p} now starts from “${name}”.`);
    } else {
      offerPlan(data, `Open the plan file “${file.name}”.`, `Plan {p} now has the plan from “${file.name}”.`);
    }
  });
  $('#save-template').onclick = () => {
    fileMenu.open = false;
    if (!allItems().length) { toast('Place a few pieces first, for example the lot and the buildings. Then save them as a template.'); return; }
    const name = (window.prompt('Name this template. For example: Client A, base layout', '') || '').trim().slice(0, 40);
    if (!name) return;
    if (addTemplate(name, plan())) toast(`Saved the template “${name}”. Start a plan from it in File > New from template.`);
  };
  $('#template-list').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const list = loadTemplates();
    const t = list.find(x => x.id === (b.dataset.tplUse || b.dataset.tplDl || b.dataset.tplDel));
    if (!t) return;
    fileMenu.open = false;
    if (b.dataset.tplUse) {
      let data;
      try { data = cleanPlan(t); } catch { toast('This template is damaged. Delete it and save it again.'); return; }
      offerPlan(data, `Start a plan from the template “${t.name}”.`, `Plan {p} now starts from “${t.name}”. Add your ideas on top.`);
    } else if (b.dataset.tplDl) {
      const { id: _id, ...data } = t;
      downloadJson(`good-measure-${SPACE}-template-${slug(t.name)}.json`, data);
    } else if (confirm(`Delete the template “${t.name}” from this browser? Plans that started from it do not change. This cannot be undone.`)) {
      saveTemplates(list.filter(x => x !== t));
      renderTemplates();
      toast(`Deleted the template “${t.name}”.`);
    }
  });
  renderTemplates();

  $('#search').addEventListener('input', renderLibrary);

  // Light and dark mode. The choice is kept in this browser.
  function syncTheme() {
    const dark = document.documentElement.dataset.theme === 'dark';
    $('#theme').setAttribute('aria-pressed', String(dark));
    $('#theme').title = dark ? 'Light mode' : 'Dark mode';
  }
  $('#theme').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('garden-planner-theme', next); } catch (e) {}
    syncTheme();
    renderBoard();
  };
  syncTheme();

  function renderAll() { renderToolbar(); renderBoard(); renderInspector(); }

  renderLibrary();
  renderAll();
  checkSharedLink();
})();
