import type { CardinalDir, MaskShapeKind, RoomFamily, RoomTemplate } from './model.ts';

function rectCells(x0: number, y0: number, w: number, h: number): Array<{ dx: number; dy: number }> {
  const out: Array<{ dx: number; dy: number }> = [];
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      out.push({ dx: x, dy: y });
    }
  }
  return out;
}

function unionCells(rects: Array<[number, number, number, number]>, subtract: Array<[number, number, number, number]> = []): Array<{ dx: number; dy: number }> {
  const set = new Set<string>();
  for (const [x0, y0, w, h] of rects) {
    for (const c of rectCells(x0, y0, w, h)) set.add(`${c.dx},${c.dy}`);
  }
  for (const [x0, y0, w, h] of subtract) {
    for (const c of rectCells(x0, y0, w, h)) set.delete(`${c.dx},${c.dy}`);
  }
  return [...set].map(k => {
    const [dx, dy] = k.split(',').map(Number);
    return { dx, dy };
  }).sort((a, b) => a.dy - b.dy || a.dx - b.dx);
}

function boundsOf(cells: Array<{ dx: number; dy: number }>) {
  let maxX = 0;
  let maxY = 0;
  for (const c of cells) {
    if (c.dx > maxX) maxX = c.dx;
    if (c.dy > maxY) maxY = c.dy;
  }
  return { width: maxX + 1, height: maxY + 1 };
}

function makeTemplate(cfg: {
  templateId: string;
  family: RoomFamily;
  shapeKind: MaskShapeKind;
  titlePrefix: string;
  subtitle: string;
  floorSprite: string;
  accentCarpet?: string;
  bannerSprite?: string;
  rects: Array<[number, number, number, number]>;
  subtract?: Array<[number, number, number, number]>;
  ports: Array<{ dx: number; dy: number; dir: CardinalDir; width?: number }>;
  stationAnchors: Array<{ dx: number; dy: number; deskSprite: string }>;
  restAnchors?: Array<{ dx: number; dy: number; slotKind: 'sofa' | 'armchair' | 'hearth' | 'garden' | 'reading' | 'tea'; sprite: string }>;
  decorAnchors?: Array<{ dx: number; dy: number; sprite: string; required?: boolean; light?: boolean }>;
}): RoomTemplate {
  const cells = unionCells(cfg.rects, cfg.subtract ?? []);
  const voidCells = cfg.subtract?.length ? unionCells(cfg.subtract) : [];
  const { width, height } = boundsOf(cells);
  return {
    templateId: cfg.templateId,
    family: cfg.family,
    shapeKind: cfg.shapeKind,
    titlePrefix: cfg.titlePrefix,
    subtitle: cfg.subtitle,
    floorSprite: cfg.floorSprite,
    accentCarpet: cfg.accentCarpet,
    bannerSprite: cfg.bannerSprite,
    width,
    height,
    cells,
    voidCells,
    ports: cfg.ports.map(p => ({ ...p, width: p.width ?? 2 })),
    stationAnchors: cfg.stationAnchors,
    restAnchors: cfg.restAnchors ?? [],
    decorAnchors: cfg.decorAnchors ?? [],
    minArea: cells.length,
    maxArea: cells.length + 12
  };
}

export const ROOM_TEMPLATES: RoomTemplate[] = [
  // 1. Council (Cross / Cruciform)
  makeTemplate({
    templateId: 'council_cross',
    family: 'council',
    shapeKind: 'cross',
    titlePrefix: 'Câmara do Conselho',
    subtitle: 'Coordenação, planos e delegação',
    floorSprite: 'floor.stone.inlay',
    accentCarpet: 'carpet.burgundy.c',
    bannerSprite: 'prop.banner.council',
    rects: [[2, 0, 6, 10], [0, 2, 10, 6]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 9, dy: 4, dir: 'e' },
      { dx: 4, dy: 9, dir: 's' },
      { dx: 0, dy: 4, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 4, dy: 4, deskSprite: 'furniture.desk.council' },
      { dx: 3, dy: 2, deskSprite: 'furniture.desk.gilded' },
      { dx: 6, dy: 2, deskSprite: 'furniture.desk.gilded' },
      { dx: 3, dy: 7, deskSprite: 'furniture.desk.lectern' },
      { dx: 6, dy: 7, deskSprite: 'furniture.desk.lectern' }
    ],
    restAnchors: [
      { dx: 1, dy: 6, slotKind: 'armchair', sprite: 'furniture.armchair.velvet' },
      { dx: 8, dy: 6, slotKind: 'armchair', sprite: 'furniture.armchair.velvet' }
    ],
    decorAnchors: [
      { dx: 2, dy: 0, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 7, dy: 0, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 1, dy: 2, sprite: 'furniture.bookshelf.arcane.glow', required: true },
      { dx: 8, dy: 2, sprite: 'furniture.bookshelf.grimoire.case', required: true },
      { dx: 4, dy: 2, sprite: 'prop.globe.brass' }
    ]
  }),

  // 2. Council (Stepped Octagon / Chamfered)
  makeTemplate({
    templateId: 'council_octo',
    family: 'council',
    shapeKind: 'chamfered',
    titlePrefix: 'Rotunda do Conselho',
    subtitle: 'Conselho superior e decretos',
    floorSprite: 'floor.stone.mosaic',
    bannerSprite: 'prop.banner.council',
    rects: [[1, 0, 8, 10], [0, 1, 10, 8]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 9, dy: 4, dir: 'e' },
      { dx: 4, dy: 9, dir: 's' },
      { dx: 0, dy: 4, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 4, dy: 4, deskSprite: 'furniture.desk.council' },
      { dx: 2, dy: 2, deskSprite: 'furniture.desk.gilded' },
      { dx: 7, dy: 2, deskSprite: 'furniture.desk.gilded' },
      { dx: 2, dy: 7, deskSprite: 'furniture.desk.oak' },
      { dx: 7, dy: 7, deskSprite: 'furniture.desk.oak' }
    ],
    decorAnchors: [
      { dx: 4, dy: 1, sprite: 'prop.crystal.01', required: true, light: true },
      { dx: 1, dy: 1, sprite: 'arch.pillar.arcane', required: true },
      { dx: 8, dy: 1, sprite: 'arch.pillar.arcane', required: true },
      { dx: 1, dy: 8, sprite: 'prop.fern.potted' },
      { dx: 8, dy: 8, sprite: 'prop.fern.potted' }
    ]
  }),

  // 3. Workshops (L-shaped Bench)
  makeTemplate({
    templateId: 'workshops_l_bench',
    family: 'workshops',
    shapeKind: 'l_shape',
    titlePrefix: 'Oficina dos Artífices',
    subtitle: 'Sistemas especializados e construção',
    floorSprite: 'floor.wood.oak',
    bannerSprite: 'prop.banner.workshops',
    rects: [[0, 0, 10, 6], [0, 6, 6, 4]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 9, dy: 2, dir: 'e' },
      { dx: 2, dy: 9, dir: 's' },
      { dx: 0, dy: 2, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 1, deskSprite: 'furniture.workbench.artificer' },
      { dx: 5, dy: 1, deskSprite: 'furniture.workbench.alchemy' },
      { dx: 7, dy: 1, deskSprite: 'furniture.desk.oak' },
      { dx: 2, dy: 4, deskSprite: 'furniture.workbench.anvil' },
      { dx: 7, dy: 4, deskSprite: 'furniture.workbench.artificer' },
      { dx: 2, dy: 7, deskSprite: 'furniture.desk.scrolls' },
      { dx: 4, dy: 7, deskSprite: 'furniture.workbench.alchemy' }
    ],
    decorAnchors: [
      { dx: 1, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 8, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 0, dy: 5, sprite: 'furniture.chest.oak', required: true },
      { dx: 5, dy: 8, sprite: 'prop.books.stack' }
    ]
  }),

  // 4. Workshops (T-shaped Wing)
  makeTemplate({
    templateId: 'workshops_t_wing',
    family: 'workshops',
    shapeKind: 't_shape',
    titlePrefix: 'Ala de Forja Arcana',
    subtitle: 'Bancadas modulares e prototipagem',
    floorSprite: 'floor.wood.oak',
    bannerSprite: 'prop.banner.workshops',
    rects: [[0, 0, 12, 5], [3, 5, 6, 5]],
    ports: [
      { dx: 5, dy: 0, dir: 'n' },
      { dx: 11, dy: 2, dir: 'e' },
      { dx: 5, dy: 9, dir: 's' },
      { dx: 0, dy: 2, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 1, deskSprite: 'furniture.workbench.artificer' },
      { dx: 4, dy: 1, deskSprite: 'furniture.workbench.alchemy' },
      { dx: 7, dy: 1, deskSprite: 'furniture.desk.oak' },
      { dx: 9, dy: 1, deskSprite: 'furniture.workbench.anvil' },
      { dx: 4, dy: 6, deskSprite: 'furniture.workbench.artificer' },
      { dx: 7, dy: 6, deskSprite: 'furniture.desk.scrolls' },
      { dx: 4, dy: 8, deskSprite: 'furniture.workbench.alchemy' },
      { dx: 7, dy: 8, deskSprite: 'furniture.desk.oak' }
    ],
    decorAnchors: [
      { dx: 1, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 10, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 3, dy: 4, sprite: 'furniture.bookshelf.oak.full', required: true },
      { dx: 8, dy: 4, sprite: 'furniture.chest.oak' }
    ]
  }),

  // 5. Workshops (Alcove Hall)
  makeTemplate({
    templateId: 'workshops_alcove',
    family: 'workshops',
    shapeKind: 'alcove',
    titlePrefix: 'Oficina das Alcovas',
    subtitle: 'Estações em nichos especializados',
    floorSprite: 'floor.stone.flagstone',
    bannerSprite: 'prop.banner.workshops',
    rects: [[1, 1, 8, 8], [0, 2, 1, 2], [0, 6, 1, 2], [9, 2, 1, 2], [9, 6, 1, 2]],
    ports: [
      { dx: 4, dy: 1, dir: 'n' },
      { dx: 4, dy: 8, dir: 's' }
    ],
    stationAnchors: [
      { dx: 2, dy: 2, deskSprite: 'furniture.workbench.artificer' },
      { dx: 7, dy: 2, deskSprite: 'furniture.workbench.alchemy' },
      { dx: 2, dy: 6, deskSprite: 'furniture.desk.oak' },
      { dx: 7, dy: 6, deskSprite: 'furniture.workbench.anvil' },
      { dx: 4, dy: 4, deskSprite: 'furniture.desk.scrolls' }
    ],
    decorAnchors: [
      { dx: 1, dy: 1, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 8, dy: 1, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 4, dy: 2, sprite: 'furniture.bookshelf.oak.partial' }
    ]
  }),

  // 6. Archive (Nave with Reading Alcoves)
  makeTemplate({
    templateId: 'archive_nave_alcoves',
    family: 'archive',
    shapeKind: 'alcove',
    titlePrefix: 'Arquivo de Grimórios',
    subtitle: 'Estantes, decretos e memória viva',
    floorSprite: 'floor.wood.herringbone',
    bannerSprite: 'prop.banner.archive',
    rects: [[2, 0, 6, 10], [0, 1, 2, 3], [0, 6, 2, 3], [8, 1, 2, 3], [8, 6, 2, 3]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 4, dy: 9, dir: 's' }
    ],
    stationAnchors: [
      { dx: 4, dy: 3, deskSprite: 'furniture.desk.lectern' },
      { dx: 4, dy: 6, deskSprite: 'furniture.desk.scrolls' },
      { dx: 1, dy: 2, deskSprite: 'furniture.desk.scribe' },
      { dx: 8, dy: 7, deskSprite: 'furniture.desk.scribe' }
    ],
    restAnchors: [
      { dx: 1, dy: 7, slotKind: 'reading', sprite: 'furniture.armchair.velvet' },
      { dx: 8, dy: 2, slotKind: 'reading', sprite: 'furniture.armchair.velvet' }
    ],
    decorAnchors: [
      { dx: 0, dy: 1, sprite: 'furniture.bookshelf.grimoire.case', required: true },
      { dx: 9, dy: 1, sprite: 'furniture.bookshelf.arcane.glow', required: true },
      { dx: 0, dy: 6, sprite: 'furniture.bookshelf.archive.tall', required: true },
      { dx: 9, dy: 6, sprite: 'furniture.bookshelf.oak.full', required: true },
      { dx: 3, dy: 1, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 6, dy: 8, sprite: 'prop.candelabra.01', required: true, light: true }
    ]
  }),

  // 7. Archive (U-shaped Cloister Stacks)
  makeTemplate({
    templateId: 'archive_u_cloister',
    family: 'archive',
    shapeKind: 'u_shape',
    titlePrefix: 'Claustro dos Tomos',
    subtitle: 'Acervo em ferradura e leitura',
    floorSprite: 'floor.wood.herringbone',
    bannerSprite: 'prop.banner.archive',
    rects: [[0, 0, 10, 4], [0, 4, 4, 5], [6, 4, 4, 5]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 9, dy: 1, dir: 'e' },
      { dx: 0, dy: 1, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 2, deskSprite: 'furniture.desk.scribe' },
      { dx: 7, dy: 2, deskSprite: 'furniture.desk.lectern' },
      { dx: 1, dy: 6, deskSprite: 'furniture.desk.scrolls' },
      { dx: 8, dy: 6, deskSprite: 'furniture.desk.scrolls' }
    ],
    restAnchors: [
      { dx: 2, dy: 7, slotKind: 'reading', sprite: 'furniture.chair.oak' },
      { dx: 7, dy: 7, slotKind: 'reading', sprite: 'furniture.chair.oak' }
    ],
    decorAnchors: [
      { dx: 4, dy: 1, sprite: 'furniture.bookshelf.arcane.glow', required: true },
      { dx: 5, dy: 1, sprite: 'furniture.bookshelf.grimoire.case', required: true },
      { dx: 0, dy: 5, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 9, dy: 5, sprite: 'prop.sconce.01', required: true, light: true }
    ]
  }),

  // 8. Archive (T-shaped Stacks)
  makeTemplate({
    templateId: 'archive_t_stack',
    family: 'archive',
    shapeKind: 't_shape',
    titlePrefix: 'Galeria de Pergaminhos',
    subtitle: 'Catalogação e índice incremental',
    floorSprite: 'floor.wood.oak',
    bannerSprite: 'prop.banner.archive',
    rects: [[0, 0, 10, 4], [3, 4, 4, 5]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 9, dy: 1, dir: 'e' },
      { dx: 4, dy: 8, dir: 's' },
      { dx: 0, dy: 1, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 2, deskSprite: 'furniture.desk.scribe' },
      { dx: 7, dy: 2, deskSprite: 'furniture.desk.lectern' },
      { dx: 4, dy: 6, deskSprite: 'furniture.desk.scrolls' }
    ],
    decorAnchors: [
      { dx: 1, dy: 0, sprite: 'furniture.bookshelf.archive.tall', required: true },
      { dx: 8, dy: 0, sprite: 'furniture.bookshelf.oak.full', required: true },
      { dx: 4, dy: 1, sprite: 'prop.crystal.01', required: true, light: true }
    ]
  }),

  // 9. Guardians (Cruciform Watchpost)
  makeTemplate({
    templateId: 'guardians_bastion_cross',
    family: 'guardians',
    shapeKind: 'cross',
    titlePrefix: 'Bastião dos Guardiões',
    subtitle: 'Verificadores determinísticos e contratos',
    floorSprite: 'floor.stone.slate',
    bannerSprite: 'prop.banner.guardians',
    rects: [[2, 0, 5, 9], [0, 2, 9, 5]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 8, dy: 4, dir: 'e' },
      { dx: 4, dy: 8, dir: 's' },
      { dx: 0, dy: 4, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 4, dy: 4, deskSprite: 'furniture.workbench.astrolabe' },
      { dx: 2, dy: 2, deskSprite: 'furniture.desk.gilded' },
      { dx: 6, dy: 2, deskSprite: 'furniture.workbench.anvil' },
      { dx: 2, dy: 6, deskSprite: 'furniture.desk.oak' },
      { dx: 6, dy: 6, deskSprite: 'furniture.workbench.astrolabe' }
    ],
    decorAnchors: [
      { dx: 3, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 5, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 1, dy: 4, sprite: 'arch.pillar.stone', required: true },
      { dx: 7, dy: 4, sprite: 'arch.pillar.stone', required: true }
    ]
  }),

  // 10. Guardians (L-shaped Post)
  makeTemplate({
    templateId: 'guardians_l_post',
    family: 'guardians',
    shapeKind: 'l_shape',
    titlePrefix: 'Posto de Inspeção',
    subtitle: 'Guardiões de referências e Unity',
    floorSprite: 'floor.stone.slate',
    bannerSprite: 'prop.banner.guardians',
    rects: [[0, 0, 8, 5], [0, 5, 5, 4]],
    ports: [
      { dx: 3, dy: 0, dir: 'n' },
      { dx: 7, dy: 2, dir: 'e' },
      { dx: 2, dy: 8, dir: 's' },
      { dx: 0, dy: 2, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 2, deskSprite: 'furniture.workbench.astrolabe' },
      { dx: 5, dy: 2, deskSprite: 'furniture.workbench.anvil' },
      { dx: 2, dy: 6, deskSprite: 'furniture.desk.gilded' }
    ],
    decorAnchors: [
      { dx: 1, dy: 0, sprite: 'prop.crystal.01', required: true, light: true },
      { dx: 6, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 4, dy: 6, sprite: 'furniture.memorial_plinth' }
    ]
  }),

  // 11. Academy (Stepped Amphitheater)
  makeTemplate({
    templateId: 'academy_amphitheater',
    family: 'academy',
    shapeKind: 'amphitheater',
    titlePrefix: 'Academia / Anfiteatro',
    subtitle: 'Candidaturas, ensaios e revisão',
    floorSprite: 'floor.stone.inlay',
    bannerSprite: 'prop.banner.academy',
    rects: [[2, 0, 6, 3], [1, 3, 8, 3], [0, 6, 10, 4]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 9, dy: 7, dir: 'e' },
      { dx: 4, dy: 9, dir: 's' },
      { dx: 0, dy: 7, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 4, dy: 1, deskSprite: 'furniture.academy_podium' },
      { dx: 2, dy: 4, deskSprite: 'furniture.desk.lectern' },
      { dx: 7, dy: 4, deskSprite: 'furniture.desk.lectern' },
      { dx: 2, dy: 7, deskSprite: 'furniture.desk.oak' },
      { dx: 7, dy: 7, deskSprite: 'furniture.desk.oak' }
    ],
    restAnchors: [
      { dx: 4, dy: 7, slotKind: 'reading', sprite: 'furniture.chair.oak' },
      { dx: 5, dy: 7, slotKind: 'reading', sprite: 'furniture.chair.oak' }
    ],
    decorAnchors: [
      { dx: 2, dy: 0, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 7, dy: 0, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 1, dy: 3, sprite: 'furniture.bookshelf.arcane.glow', required: true },
      { dx: 8, dy: 3, sprite: 'furniture.notice_board', required: true }
    ]
  }),

  // 12. Academy (U-shaped Trial Chamber)
  makeTemplate({
    templateId: 'academy_u_trial',
    family: 'academy',
    shapeKind: 'u_shape',
    titlePrefix: 'Sala de Provas',
    subtitle: 'Staging, diff e avaliação independente',
    floorSprite: 'floor.stone.mosaic',
    bannerSprite: 'prop.banner.academy',
    rects: [[0, 0, 9, 4], [0, 4, 3, 5], [6, 4, 3, 5]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 8, dy: 1, dir: 'e' },
      { dx: 0, dy: 1, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 4, dy: 2, deskSprite: 'furniture.academy_podium' },
      { dx: 1, dy: 6, deskSprite: 'furniture.desk.lectern' },
      { dx: 7, dy: 6, deskSprite: 'furniture.desk.lectern' }
    ],
    decorAnchors: [
      { dx: 2, dy: 0, sprite: 'prop.crystal.01', required: true, light: true },
      { dx: 6, dy: 0, sprite: 'prop.crystal.01', required: true, light: true }
    ]
  }),

  // 13. Scribes (L-shaped Scriptorium)
  makeTemplate({
    templateId: 'scribes_l_scriptorium',
    family: 'scribes',
    shapeKind: 'l_shape',
    titlePrefix: 'Escrivania e Cartografia',
    subtitle: 'Walkthrough, GDD e revisões',
    floorSprite: 'floor.wood.herringbone',
    bannerSprite: 'prop.banner.scribes',
    rects: [[0, 0, 9, 5], [4, 5, 5, 4]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 8, dy: 2, dir: 'e' },
      { dx: 6, dy: 8, dir: 's' },
      { dx: 0, dy: 2, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 2, deskSprite: 'furniture.desk.cartography' },
      { dx: 6, dy: 2, deskSprite: 'furniture.desk.scribe' },
      { dx: 5, dy: 6, deskSprite: 'furniture.desk.scrolls' },
      { dx: 7, dy: 6, deskSprite: 'furniture.desk.scribe' }
    ],
    decorAnchors: [
      { dx: 0, dy: 0, sprite: 'furniture.bookshelf.oak.full', required: true },
      { dx: 1, dy: 0, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 7, dy: 0, sprite: 'prop.globe.brass', required: true }
    ]
  }),

  // 14. Scribes (Chamfered Map Hall)
  makeTemplate({
    templateId: 'scribes_chamfered',
    family: 'scribes',
    shapeKind: 'chamfered',
    titlePrefix: 'Sala de Cartografia',
    subtitle: 'Mapas de sistema e rotas',
    floorSprite: 'floor.wood.oak',
    bannerSprite: 'prop.banner.scribes',
    rects: [[1, 0, 6, 8], [0, 1, 8, 6]],
    ports: [
      { dx: 3, dy: 0, dir: 'n' },
      { dx: 7, dy: 3, dir: 'e' },
      { dx: 3, dy: 7, dir: 's' },
      { dx: 0, dy: 3, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 3, dy: 3, deskSprite: 'furniture.desk.cartography' },
      { dx: 2, dy: 5, deskSprite: 'furniture.desk.scribe' },
      { dx: 5, dy: 5, deskSprite: 'furniture.desk.scrolls' }
    ],
    decorAnchors: [
      { dx: 1, dy: 1, sprite: 'prop.globe.brass', required: true },
      { dx: 6, dy: 1, sprite: 'prop.sconce.01', required: true, light: true }
    ]
  }),

  // 15. Reporter (Alcove Study)
  makeTemplate({
    templateId: 'reporter_alcove',
    family: 'reporter',
    shapeKind: 'alcove',
    titlePrefix: 'Posto da Relatora',
    subtitle: 'Pareceres e fechamento proporcional',
    floorSprite: 'floor.stone.inlay',
    bannerSprite: 'prop.banner.reporter',
    rects: [[1, 0, 6, 7], [0, 2, 8, 3]],
    ports: [
      { dx: 3, dy: 0, dir: 'n' },
      { dx: 7, dy: 3, dir: 'e' },
      { dx: 3, dy: 6, dir: 's' },
      { dx: 0, dy: 3, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 3, dy: 2, deskSprite: 'furniture.desk.reporter' },
      { dx: 2, dy: 5, deskSprite: 'furniture.desk.scribe' },
      { dx: 5, dy: 5, deskSprite: 'furniture.desk.gilded' }
    ],
    decorAnchors: [
      { dx: 1, dy: 0, sprite: 'furniture.bookshelf.oak.partial', required: true },
      { dx: 5, dy: 0, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 1, dy: 5, sprite: 'prop.hourglass' }
    ]
  }),

  // 16. Reporter (T-shaped Chancery)
  makeTemplate({
    templateId: 'reporter_t_chancery',
    family: 'reporter',
    shapeKind: 't_shape',
    titlePrefix: 'Chancelaria de Pareceres',
    subtitle: 'Síntese de evidências e pendências',
    floorSprite: 'floor.wood.herringbone',
    bannerSprite: 'prop.banner.reporter',
    rects: [[0, 0, 8, 4], [2, 4, 4, 4]],
    ports: [
      { dx: 3, dy: 0, dir: 'n' },
      { dx: 7, dy: 1, dir: 'e' },
      { dx: 3, dy: 7, dir: 's' },
      { dx: 0, dy: 1, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 2, deskSprite: 'furniture.desk.reporter' },
      { dx: 5, dy: 2, deskSprite: 'furniture.desk.reporter' },
      { dx: 3, dy: 5, deskSprite: 'furniture.desk.lectern' }
    ],
    decorAnchors: [
      { dx: 1, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 6, dy: 0, sprite: 'prop.sconce.01', required: true, light: true }
    ]
  }),

  // 17. Correspondence & Memorial (Portico Hall)
  makeTemplate({
    templateId: 'correspondence_portico',
    family: 'correspondence',
    shapeKind: 'portico',
    titlePrefix: 'Correspondência e Memorial',
    subtitle: 'Cartas lacradas, conselho e incidentes',
    floorSprite: 'floor.stone.flagstone',
    bannerSprite: 'prop.banner.correspondence',
    rects: [[0, 1, 9, 6], [2, 0, 5, 1]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 8, dy: 3, dir: 'e' },
      { dx: 4, dy: 6, dir: 's' },
      { dx: 0, dy: 3, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 3, deskSprite: 'furniture.desk.reporter' },
      { dx: 6, dy: 3, deskSprite: 'furniture.desk.scribe' }
    ],
    restAnchors: [
      { dx: 4, dy: 5, slotKind: 'tea', sprite: 'furniture.table.tea' }
    ],
    decorAnchors: [
      { dx: 1, dy: 1, sprite: 'furniture.mail_rack', required: true },
      { dx: 7, dy: 1, sprite: 'furniture.notice_board', required: true },
      { dx: 4, dy: 1, sprite: 'furniture.memorial_plinth', required: true },
      { dx: 0, dy: 1, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 8, dy: 1, sprite: 'prop.candelabra.01', required: true, light: true }
    ]
  }),

  // 18. Correspondence (L-shaped Dispatch)
  makeTemplate({
    templateId: 'correspondence_l_dispatch',
    family: 'correspondence',
    shapeKind: 'l_shape',
    titlePrefix: 'Salão das Cartas Lacradas',
    subtitle: 'Perguntas bloqueantes e memorial',
    floorSprite: 'floor.wood.oak',
    bannerSprite: 'prop.banner.correspondence',
    rects: [[0, 0, 8, 4], [0, 4, 4, 4]],
    ports: [
      { dx: 3, dy: 0, dir: 'n' },
      { dx: 7, dy: 1, dir: 'e' },
      { dx: 1, dy: 7, dir: 's' },
      { dx: 0, dy: 2, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 2, dy: 2, deskSprite: 'furniture.desk.reporter' },
      { dx: 5, dy: 2, deskSprite: 'furniture.desk.scrolls' }
    ],
    decorAnchors: [
      { dx: 1, dy: 0, sprite: 'furniture.mail_rack', required: true },
      { dx: 6, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 2, dy: 5, sprite: 'furniture.memorial_plinth', required: true }
    ]
  }),

  // 19. Lounge (L-shaped Hearth Hall for Idle Mages)
  makeTemplate({
    templateId: 'lounge_hearth',
    family: 'lounge',
    shapeKind: 'l_shape',
    titlePrefix: 'Salão da Lareira',
    subtitle: 'Repouso e leitura recreativa dos magos ociosos',
    floorSprite: 'floor.wood.herringbone',
    rects: [[0, 0, 9, 5], [4, 5, 5, 4]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 8, dy: 2, dir: 'e' },
      { dx: 6, dy: 8, dir: 's' },
      { dx: 0, dy: 2, dir: 'w' }
    ],
    stationAnchors: [],
    restAnchors: [
      { dx: 2, dy: 2, slotKind: 'sofa', sprite: 'furniture.sofa.burgundy' },
      { dx: 6, dy: 2, slotKind: 'hearth', sprite: 'furniture.armchair.velvet' },
      { dx: 7, dy: 3, slotKind: 'tea', sprite: 'furniture.table.tea' },
      { dx: 5, dy: 6, slotKind: 'reading', sprite: 'furniture.armchair.velvet' },
      { dx: 7, dy: 6, slotKind: 'reading', sprite: 'furniture.chair.oak' },
      { dx: 5, dy: 7, slotKind: 'reading', sprite: 'furniture.chair.oak' }
    ],
    decorAnchors: [
      { dx: 7, dy: 0, sprite: 'furniture.hearth.lit_01', required: true, light: true },
      { dx: 1, dy: 0, sprite: 'furniture.bookshelf.oak.full', required: true },
      { dx: 4, dy: 8, sprite: 'prop.fern.potted' },
      { dx: 0, dy: 4, sprite: 'prop.candelabra.01', required: true, light: true }
    ]
  }),

  // 20. Refectory (T-shaped Tea & Dining Hall)
  makeTemplate({
    templateId: 'refectory_hall',
    family: 'refectory',
    shapeKind: 't_shape',
    titlePrefix: 'Refeitório e Chá',
    subtitle: 'Convivência entre jornadas (decorativo)',
    floorSprite: 'floor.wood.oak',
    rects: [[0, 0, 10, 5], [3, 5, 4, 4]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 9, dy: 2, dir: 'e' },
      { dx: 4, dy: 8, dir: 's' },
      { dx: 0, dy: 2, dir: 'w' }
    ],
    stationAnchors: [],
    restAnchors: [
      { dx: 2, dy: 2, slotKind: 'tea', sprite: 'furniture.table.dining' },
      { dx: 6, dy: 2, slotKind: 'tea', sprite: 'furniture.table.dining' },
      { dx: 4, dy: 6, slotKind: 'tea', sprite: 'furniture.table.tea' },
      { dx: 2, dy: 3, slotKind: 'armchair', sprite: 'furniture.chair.oak' },
      { dx: 7, dy: 3, slotKind: 'armchair', sprite: 'furniture.chair.oak' },
      { dx: 5, dy: 7, slotKind: 'armchair', sprite: 'furniture.chair.oak' }
    ],
    decorAnchors: [
      { dx: 1, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 8, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 0, dy: 4, sprite: 'prop.fern.potted' }
    ]
  }),

  // 21. Courtyard (Cloister U/Ring with Inner Garden & Fountain)
  makeTemplate({
    templateId: 'courtyard_cloister',
    family: 'courtyard',
    shapeKind: 'courtyard',
    titlePrefix: 'Jardim do Claustro',
    subtitle: 'Pátio interno com fonte e vegetação',
    floorSprite: 'floor.courtyard.stone',
    rects: [[0, 0, 10, 10]],
    subtract: [[4, 4, 2, 2]],
    ports: [
      { dx: 4, dy: 0, dir: 'n' },
      { dx: 9, dy: 4, dir: 'e' },
      { dx: 4, dy: 9, dir: 's' },
      { dx: 0, dy: 4, dir: 'w' }
    ],
    stationAnchors: [],
    restAnchors: [
      { dx: 2, dy: 2, slotKind: 'garden', sprite: 'prop.bench.stone' },
      { dx: 7, dy: 2, slotKind: 'garden', sprite: 'prop.bench.stone' },
      { dx: 2, dy: 7, slotKind: 'garden', sprite: 'prop.bench.stone' },
      { dx: 7, dy: 7, slotKind: 'garden', sprite: 'prop.bench.stone' }
    ],
    decorAnchors: [
      { dx: 4, dy: 4, sprite: 'prop.fountain.01', required: true },
      { dx: 1, dy: 1, sprite: 'prop.tree.courtyard', required: true },
      { dx: 8, dy: 8, sprite: 'prop.tree.courtyard', required: true },
      { dx: 1, dy: 8, sprite: 'prop.flowerbed.violet', required: true },
      { dx: 8, dy: 1, sprite: 'prop.flowerbed.violet', required: true },
      { dx: 4, dy: 1, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 4, dy: 8, sprite: 'prop.candelabra.01', required: true, light: true }
    ]
  }),

  // 22. Gallery (Elbow Connector)
  makeTemplate({
    templateId: 'gallery_elbow',
    family: 'gallery',
    shapeKind: 'elbow',
    titlePrefix: 'Galeria das Estátuas',
    subtitle: 'Circulação, exposição e leitura leve',
    floorSprite: 'floor.stone.flagstone',
    rects: [[0, 0, 8, 4], [4, 4, 4, 5]],
    ports: [
      { dx: 2, dy: 0, dir: 'n' },
      { dx: 7, dy: 1, dir: 'e' },
      { dx: 5, dy: 8, dir: 's' },
      { dx: 0, dy: 1, dir: 'w' }
    ],
    stationAnchors: [],
    restAnchors: [
      { dx: 2, dy: 2, slotKind: 'reading', sprite: 'prop.bench.stone' },
      { dx: 5, dy: 6, slotKind: 'reading', sprite: 'prop.bench.stone' }
    ],
    decorAnchors: [
      { dx: 5, dy: 1, sprite: 'arch.pillar.stone', required: true },
      { dx: 1, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 6, dy: 4, sprite: 'furniture.bookshelf.oak.partial' }
    ]
  }),

  // 23. Gallery (Portico Bridge)
  makeTemplate({
    templateId: 'gallery_bridge',
    family: 'gallery',
    shapeKind: 'portico',
    titlePrefix: 'Pórtico das Alas',
    subtitle: 'Vestíbulo de transição entre setores',
    floorSprite: 'floor.stone.inlay',
    rects: [[0, 1, 8, 4], [2, 0, 4, 6]],
    ports: [
      { dx: 3, dy: 0, dir: 'n' },
      { dx: 7, dy: 2, dir: 'e' },
      { dx: 3, dy: 5, dir: 's' },
      { dx: 0, dy: 2, dir: 'w' }
    ],
    stationAnchors: [],
    restAnchors: [
      { dx: 5, dy: 2, slotKind: 'reading', sprite: 'furniture.chair.oak' }
    ],
    decorAnchors: [
      { dx: 2, dy: 1, sprite: 'arch.pillar.arcane', required: true },
      { dx: 5, dy: 1, sprite: 'arch.pillar.arcane', required: true },
      { dx: 3, dy: 1, sprite: 'prop.candelabra.01', required: true, light: true }
    ]
  }),

  // 24. Workshops Large Annex (Cruciform Grand Atelier for 60-100 agent scale)
  makeTemplate({
    templateId: 'workshops_grand_cross',
    family: 'workshops',
    shapeKind: 'cross',
    titlePrefix: 'Grande Oficina Central',
    subtitle: 'Múltiplas bancadas de artífices em ala expandida',
    floorSprite: 'floor.wood.oak',
    bannerSprite: 'prop.banner.workshops',
    rects: [[2, 0, 8, 12], [0, 2, 12, 8]],
    ports: [
      { dx: 5, dy: 0, dir: 'n' },
      { dx: 11, dy: 5, dir: 'e' },
      { dx: 5, dy: 11, dir: 's' },
      { dx: 0, dy: 5, dir: 'w' }
    ],
    stationAnchors: [
      { dx: 3, dy: 1, deskSprite: 'furniture.workbench.artificer' },
      { dx: 7, dy: 1, deskSprite: 'furniture.workbench.alchemy' },
      { dx: 1, dy: 3, deskSprite: 'furniture.desk.oak' },
      { dx: 4, dy: 3, deskSprite: 'furniture.workbench.anvil' },
      { dx: 7, dy: 3, deskSprite: 'furniture.desk.scrolls' },
      { dx: 10, dy: 3, deskSprite: 'furniture.workbench.artificer' },
      { dx: 1, dy: 7, deskSprite: 'furniture.workbench.alchemy' },
      { dx: 4, dy: 7, deskSprite: 'furniture.desk.oak' },
      { dx: 7, dy: 7, deskSprite: 'furniture.workbench.artificer' },
      { dx: 10, dy: 7, deskSprite: 'furniture.desk.scrolls' },
      { dx: 3, dy: 10, deskSprite: 'furniture.workbench.anvil' },
      { dx: 7, dy: 10, deskSprite: 'furniture.desk.oak' }
    ],
    decorAnchors: [
      { dx: 2, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 9, dy: 0, sprite: 'prop.sconce.01', required: true, light: true },
      { dx: 5, dy: 5, sprite: 'prop.candelabra.01', required: true, light: true },
      { dx: 2, dy: 11, sprite: 'furniture.chest.oak' }
    ]
  })
];

export function getTemplatesForFamily(family: RoomFamily): RoomTemplate[] {
  return ROOM_TEMPLATES.filter(t => t.family === family);
}
