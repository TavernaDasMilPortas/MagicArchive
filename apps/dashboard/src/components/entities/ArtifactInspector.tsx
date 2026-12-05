import React from 'react';
import type { DecorInstance } from '../../world/model';
import type { DrawerKind } from '../shell/ActionBar';

interface ArtifactInspectorProps {
  decor: DecorInstance;
  onLocate: () => void;
  onOpenDrawer: (drawer: DrawerKind) => void;
}

export const ArtifactInspector: React.FC<ArtifactInspectorProps> = ({ decor, onLocate, onOpenDrawer }) => {
  const isBooks = decor.sprite.includes('bookshelf');
  const isMail = decor.sprite.includes('mail') || decor.sprite.includes('notice');
  const isMemorial = decor.sprite.includes('memorial');
  const isFountain = decor.sprite.includes('fountain');

  const label = isBooks
    ? 'Estante do Acervo'
    : isMail
    ? 'Correio / Mural Arcano'
    : isMemorial
    ? 'Plinto Memorial'
    : isFountain
    ? 'Fonte do Claustro'
    : 'Artefato da Biblioteca';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="folio-card parchment">
        <div className="entry-head">
          <h3 className="folio-title">{label}</h3>
          <span className="badge">{decor.layer}</span>
        </div>
        <p className="meta">Sprite: <code>{decor.sprite}</code> · Ala: {decor.roomId}</p>
        <p className="meta">Posição: ({decor.x}, {decor.y}) · Colisão física: {decor.collision ? 'sim' : 'não'}</p>
        <div className="btn-row">
          <button type="button" className="btn-gold" onClick={onLocate}>Localizar Objeto</button>
          {isBooks && <button type="button" onClick={() => onOpenDrawer('grimoires')}>Pesquisar Grimórios</button>}
          {isMail && <button type="button" onClick={() => onOpenDrawer('inbox')}>Abrir Correspondência</button>}
          {isMemorial && <button type="button" onClick={() => onOpenDrawer('grimoires')}>Ver Incidentes</button>}
        </div>
      </div>
    </div>
  );
};
