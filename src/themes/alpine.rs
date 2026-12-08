//! Alpine's froststone and fir-jade pieces. Each facet is an original polygon
//! on a 48-pixel grid, enlarged with nearest-neighbor sampling.

use crate::chess::{Color as Side, Piece as PieceKind};

use super::BoardPalette;

pub(super) const BOARD: BoardPalette = BoardPalette {
    light: 0xe4ead2,
    dark: 0x8b9b77,
    selected: [0xc2e7de, 0x78ae9e],
    check: [0xf4b6a4, 0xb75e50],
    accent: 0x216657,
    frame: 0x9da88b,
};

const GRID: usize = 48;
type Point = (i32, i32);

#[derive(Clone, Copy)]
#[repr(usize)]
enum Ink {
    Clear,
    Rim,
    Crevice,
    Shade,
    Face,
    Sun,
    Glint,
    Inclusion,
}

const FROSTSTONE: [[u8; 4]; 8] = [
    [0, 0, 0, 0],      // transparent
    [38, 54, 54, 255], // charcoal-grey edge
    [68, 93, 94, 255], // deep slate
    [111, 150, 151, 255],
    [173, 205, 207, 255],
    [220, 239, 239, 255],
    [249, 252, 230, 255],
    [136, 172, 157, 255], // herbal green inclusion
];

const FIR_JADE: [[u8; 4]; 8] = [
    [0, 0, 0, 0],
    [15, 29, 28, 255],
    [22, 45, 42, 255],
    [29, 65, 57, 255],
    [40, 83, 69, 255],
    [74, 126, 101, 255],
    [158, 202, 150, 255],
    [205, 175, 104, 255], // amber inclusion
];

struct Carving([Ink; GRID * GRID]);

impl Carving {
    fn cut(&mut self, ink: Ink, plane: &[Point]) {
        let (mut left, mut right, mut top, mut bottom) = (GRID as i32, 0, GRID as i32, 0);
        for &(x, y) in plane {
            left = left.min(x);
            right = right.max(x);
            top = top.min(y);
            bottom = bottom.max(y);
        }
        for y in top..bottom {
            for x in left..right {
                if inside(plane, 2 * x + 1, 2 * y + 1) {
                    self.0[y as usize * GRID + x as usize] = ink;
                }
            }
        }
    }

    fn base(&mut self, half_width: i32) {
        use Ink::{Crevice, Face, Glint, Inclusion, Rim, Shade, Sun};
        let l = 24 - half_width;
        let r = 24 + half_width;
        self.cut(
            Rim,
            &[
                (l + 5, 34),
                (r - 5, 34),
                (r - 4, 37),
                (r, 40),
                (r, 43),
                (r - 2, 45),
                (l + 3, 45),
                (l, 43),
                (l, 40),
                (l + 3, 37),
            ],
        );
        self.cut(Shade, &[(l + 2, 41), (r - 1, 41), (r - 2, 43), (l + 3, 44)]);
        self.cut(
            Face,
            &[
                (l + 2, 40),
                (l + 5, 37),
                (l + 6, 35),
                (r - 6, 35),
                (r - 4, 38),
                (r - 1, 40),
            ],
        );
        self.cut(
            Sun,
            &[
                (l + 2, 40),
                (l + 5, 37),
                (l + 7, 35),
                (r - 6, 35),
                (r - 8, 38),
                (l + 9, 39),
            ],
        );
        self.cut(Glint, &[(l + 5, 39), (l + 8, 37), (l + 9, 37), (l + 7, 39)]);
        self.cut(
            Crevice,
            &[(l + 4, 41), (r - 2, 40), (r - 3, 42), (l + 6, 42)],
        );
        self.cut(Inclusion, &[(22, 42), (24, 41), (26, 42), (24, 43)]);
    }
}

fn inside(plane: &[Point], px: i32, py: i32) -> bool {
    let mut hit = false;
    for (&(ax, ay), &(bx, by)) in plane.iter().zip(plane.iter().cycle().skip(1)) {
        let (ax, ay, bx, by) = (2 * ax, 2 * ay, 2 * bx, 2 * by);
        if (ay > py) == (by > py) {
            continue;
        }
        let delta = (px - ax) * (by - ay) - (bx - ax) * (py - ay);
        if (by > ay && delta < 0) || (by < ay && delta > 0) {
            hit = !hit;
        }
    }
    hit
}

pub(super) fn piece_rgba(kind: PieceKind, side: Side, size: u32) -> Vec<u8> {
    let mut art = Carving([Ink::Clear; GRID * GRID]);
    let half_width = match kind {
        PieceKind::Pawn => pawn(&mut art),
        PieceKind::Knight => knight(&mut art),
        PieceKind::Bishop => bishop(&mut art),
        PieceKind::Rook => rook(&mut art),
        PieceKind::Queen => queen(&mut art),
        PieceKind::King => king(&mut art),
    };
    art.base(half_width);
    let palette = match side {
        Side::White => FROSTSTONE,
        Side::Black => FIR_JADE,
    };
    let size = size as usize;
    let mut pixels = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        let row = y * GRID / size * GRID;
        for x in 0..size {
            pixels.extend_from_slice(&palette[art.0[row + x * GRID / size] as usize]);
        }
    }
    pixels
}

fn pawn(c: &mut Carving) -> i32 {
    use Ink::*;
    // A low, rounded cairn stone supported by a narrow neck.
    c.cut(
        Rim,
        &[
            (20, 16),
            (27, 16),
            (32, 19),
            (34, 23),
            (31, 28),
            (28, 30),
            (30, 34),
            (33, 37),
            (15, 37),
            (18, 34),
            (20, 30),
            (16, 27),
            (14, 23),
            (16, 19),
        ],
    );
    c.cut(
        Shade,
        &[(20, 29), (28, 28), (29, 34), (31, 36), (17, 36), (20, 32)],
    );
    c.cut(Face, &[(19, 30), (25, 31), (25, 34), (27, 36), (18, 36)]);
    c.cut(
        Face,
        &[
            (20, 17),
            (27, 17),
            (32, 21),
            (32, 24),
            (27, 28),
            (21, 28),
            (16, 25),
            (16, 21),
        ],
    );
    c.cut(
        Sun,
        &[(20, 17), (26, 17), (29, 20), (25, 24), (16, 24), (16, 21)],
    );
    c.cut(Glint, &[(20, 18), (24, 18), (23, 20), (18, 21)]);
    c.cut(Crevice, &[(25, 24), (32, 22), (31, 26), (28, 28), (22, 28)]);
    c.cut(Inclusion, &[(24, 25), (28, 24), (26, 26), (23, 27)]);
    12
}

fn knight(c: &mut Carving) -> i32 {
    use Ink::*;
    // An ibex-like horse with a peaked mane and a projecting muzzle.
    c.cut(
        Rim,
        &[
            (15, 9),
            (21, 13),
            (25, 9),
            (28, 15),
            (34, 18),
            (36, 23),
            (41, 26),
            (39, 30),
            (34, 31),
            (29, 28),
            (27, 30),
            (30, 34),
            (35, 37),
            (12, 37),
            (13, 31),
            (12, 26),
            (13, 19),
            (16, 15),
        ],
    );
    c.cut(
        Shade,
        &[
            (16, 12),
            (21, 15),
            (25, 11),
            (27, 16),
            (18, 21),
            (16, 28),
            (20, 33),
            (17, 37),
            (13, 37),
            (14, 30),
            (13, 26),
            (14, 20),
            (17, 16),
        ],
    );
    c.cut(
        Face,
        &[
            (25, 12),
            (26, 16),
            (33, 19),
            (35, 24),
            (39, 26),
            (38, 29),
            (34, 30),
            (29, 26),
            (26, 29),
            (25, 32),
            (32, 36),
            (18, 36),
            (21, 32),
            (16, 28),
            (19, 20),
        ],
    );
    c.cut(
        Sun,
        &[
            (25, 12),
            (26, 17),
            (31, 19),
            (29, 21),
            (23, 20),
            (20, 23),
            (19, 28),
            (21, 32),
            (18, 30),
            (17, 27),
            (19, 21),
        ],
    );
    c.cut(
        Glint,
        &[(18, 20), (24, 15), (24, 17), (20, 21), (19, 24), (18, 24)],
    );
    c.cut(Crevice, &[(28, 22), (31, 20), (33, 23), (31, 24)]);
    c.cut(Inclusion, &[(30, 21), (31, 21), (32, 22), (30, 23)]);
    c.cut(Crevice, &[(22, 25), (26, 24), (29, 26), (25, 26), (23, 30)]);
    c.cut(Shade, &[(34, 25), (39, 26), (38, 29), (35, 29), (32, 26)]);
    15
}

fn bishop(c: &mut Carving) -> i32 {
    use Ink::*;
    // A diagonal cleft makes a granite mitre read apart from the pawn.
    c.cut(
        Rim,
        &[
            (24, 6),
            (30, 12),
            (32, 18),
            (28, 22),
            (34, 20),
            (34, 24),
            (29, 29),
            (28, 31),
            (30, 34),
            (34, 37),
            (14, 37),
            (19, 32),
            (19, 29),
            (15, 25),
            (14, 20),
            (16, 15),
        ],
    );
    c.cut(
        Face,
        &[
            (24, 8),
            (29, 13),
            (30, 17),
            (25, 23),
            (28, 24),
            (32, 22),
            (32, 24),
            (28, 28),
            (26, 29),
            (28, 34),
            (31, 36),
            (17, 36),
            (21, 31),
            (20, 28),
            (16, 24),
            (15, 20),
            (18, 15),
        ],
    );
    c.cut(
        Sun,
        &[(24, 8), (27, 12), (23, 18), (20, 22), (16, 21), (18, 15)],
    );
    c.cut(
        Glint,
        &[(21, 12), (24, 9), (24, 12), (20, 16), (19, 17), (19, 15)],
    );
    c.cut(
        Shade,
        &[
            (28, 25),
            (31, 23),
            (29, 27),
            (25, 30),
            (28, 35),
            (25, 36),
            (23, 31),
            (24, 28),
            (20, 26),
        ],
    );
    c.cut(Crevice, &[(25, 22), (29, 18), (28, 21), (25, 25), (22, 24)]);
    c.cut(
        Inclusion,
        &[(25, 20), (26, 20), (26, 21), (23, 24), (22, 23)],
    );
    14
}

fn rook(c: &mut Carving) -> i32 {
    use Ink::*;
    // Square watchtower with strong battlements and stone courses.
    c.cut(
        Rim,
        &[
            (10, 10),
            (16, 10),
            (16, 15),
            (21, 15),
            (21, 9),
            (27, 9),
            (27, 15),
            (32, 15),
            (32, 10),
            (38, 10),
            (38, 21),
            (33, 25),
            (33, 32),
            (36, 37),
            (12, 37),
            (15, 32),
            (15, 25),
            (10, 21),
        ],
    );
    c.cut(
        Face,
        &[
            (11, 11),
            (15, 11),
            (15, 16),
            (22, 16),
            (22, 10),
            (26, 10),
            (26, 16),
            (33, 16),
            (33, 11),
            (37, 11),
            (37, 20),
            (32, 24),
            (32, 32),
            (34, 36),
            (14, 36),
            (16, 32),
            (16, 24),
            (11, 20),
        ],
    );
    c.cut(
        Sun,
        &[
            (11, 11),
            (14, 11),
            (14, 15),
            (16, 18),
            (33, 17),
            (35, 11),
            (36, 11),
            (35, 18),
            (33, 20),
            (14, 21),
            (11, 19),
        ],
    );
    c.cut(Glint, &[(13, 18), (20, 18), (19, 19), (13, 19)]);
    c.cut(
        Shade,
        &[
            (31, 22),
            (37, 20),
            (32, 25),
            (32, 32),
            (34, 36),
            (27, 36),
            (28, 25),
        ],
    );
    c.cut(
        Sun,
        &[(17, 25), (20, 25), (20, 32), (17, 35), (15, 35), (17, 32)],
    );
    c.cut(Crevice, &[(16, 24), (33, 22), (32, 25), (16, 26)]);
    c.cut(Crevice, &[(22, 34), (22, 29), (24, 26), (26, 29), (26, 34)]);
    c.cut(Inclusion, &[(23, 30), (25, 28), (25, 30), (24, 31)]);
    15
}

fn queen(c: &mut Carving) -> i32 {
    use Ink::*;
    // A five-point skyline crown with a gemstone in its fork.
    c.cut(
        Rim,
        &[
            (6, 12),
            (10, 10),
            (16, 19),
            (15, 8),
            (19, 6),
            (23, 16),
            (23, 5),
            (26, 3),
            (29, 6),
            (28, 17),
            (33, 7),
            (37, 9),
            (35, 19),
            (41, 11),
            (44, 13),
            (40, 22),
            (34, 27),
            (28, 29),
            (29, 32),
            (34, 37),
            (14, 37),
            (19, 32),
            (20, 29),
            (12, 25),
            (8, 20),
        ],
    );
    c.cut(
        Face,
        &[
            (8, 13),
            (10, 12),
            (17, 21),
            (16, 9),
            (18, 8),
            (24, 19),
            (24, 6),
            (26, 5),
            (28, 7),
            (27, 20),
            (34, 9),
            (36, 10),
            (33, 22),
            (41, 13),
            (42, 14),
            (39, 21),
            (33, 26),
            (27, 28),
            (27, 32),
            (32, 36),
            (16, 36),
            (21, 32),
            (21, 28),
            (13, 24),
            (9, 20),
        ],
    );
    c.cut(
        Sun,
        &[
            (8, 13),
            (10, 12),
            (16, 21),
            (16, 9),
            (18, 8),
            (21, 21),
            (24, 22),
            (20, 24),
            (13, 22),
        ],
    );
    c.cut(Sun, &[(24, 6), (26, 5), (27, 7), (26, 19), (24, 21)]);
    c.cut(Glint, &[(24, 6), (26, 5), (27, 7), (24, 8)]);
    c.cut(
        Shade,
        &[
            (35, 22),
            (41, 16),
            (39, 21),
            (33, 26),
            (27, 28),
            (27, 32),
            (32, 36),
            (24, 36),
            (24, 29),
            (30, 26),
        ],
    );
    c.cut(Crevice, &[(24, 20), (29, 24), (24, 28), (19, 24)]);
    c.cut(Inclusion, &[(24, 22), (27, 24), (24, 26), (21, 24)]);
    c.cut(
        Sun,
        &[(21, 29), (23, 30), (22, 34), (18, 36), (16, 36), (20, 32)],
    );
    17
}

fn king(c: &mut Carving) -> i32 {
    use Ink::*;
    // A timber summit cross sits over a broad, faceted shield.
    c.cut(
        Rim,
        &[
            (21, 3),
            (28, 3),
            (28, 9),
            (35, 9),
            (35, 16),
            (28, 16),
            (28, 19),
            (34, 19),
            (40, 23),
            (37, 30),
            (30, 32),
            (34, 37),
            (14, 37),
            (18, 32),
            (11, 30),
            (8, 23),
            (14, 19),
            (21, 19),
            (21, 16),
            (14, 16),
            (14, 9),
            (21, 9),
        ],
    );
    c.cut(
        Face,
        &[
            (22, 4),
            (27, 4),
            (27, 10),
            (34, 10),
            (34, 15),
            (27, 15),
            (27, 20),
            (33, 20),
            (38, 23),
            (36, 29),
            (28, 31),
            (32, 36),
            (16, 36),
            (20, 31),
            (12, 29),
            (10, 23),
            (15, 20),
            (22, 20),
            (22, 15),
            (15, 15),
            (15, 10),
            (22, 10),
        ],
    );
    c.cut(
        Sun,
        &[
            (22, 4),
            (24, 4),
            (24, 11),
            (33, 11),
            (33, 12),
            (23, 12),
            (23, 18),
            (22, 18),
            (22, 13),
            (15, 13),
            (15, 10),
            (22, 10),
        ],
    );
    c.cut(Glint, &[(22, 4), (24, 4), (24, 7), (22, 8)]);
    c.cut(
        Sun,
        &[(15, 20), (20, 21), (21, 24), (17, 27), (12, 27), (10, 23)],
    );
    c.cut(
        Shade,
        &[
            (35, 23),
            (38, 23),
            (36, 29),
            (28, 31),
            (32, 36),
            (25, 36),
            (24, 29),
            (29, 29),
        ],
    );
    c.cut(
        Crevice,
        &[(24, 21), (29, 25), (27, 29), (24, 32), (21, 29), (19, 25)],
    );
    c.cut(
        Inclusion,
        &[(24, 23), (27, 25), (25, 29), (24, 30), (22, 27), (21, 25)],
    );
    c.cut(Sun, &[(24, 23), (25, 24), (24, 28), (22, 25)]);
    17
}
