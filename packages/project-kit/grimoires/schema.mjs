import { hash } from '../../domain/index.mjs';

export const VALID_LAYERS = new Set(['universal', 'technology', 'domain']);

const REQUIRED_META_FIELDS = ['id', 'layer', 'version'];
const REQUIRED_SUBSTANTIVE_FIELDS = ['title', 'summary', 'mentalModel', 'limitations'];
const REQUIRED_LIST_FIELDS = [
  'implementationPatterns',
  'alternativesAndCriteria',
  'examples',
  'antiPatterns',
  'performance',
  'testing',
  'versionCompatibility',
  'technicalReferences'
];

export function canonicalCompetencyPayload(raw) {
  return {
    id: String(raw.id),
    layer: String(raw.layer),
    version: String(raw.version),
    title: String(raw.title),
    summary: String(raw.summary),
    appliesTo: Array.isArray(raw.appliesTo) ? raw.appliesTo.map(String) : [],
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    provenance: {
      source: String(raw.provenance?.source ?? 'magicarchive-builtin-grimoire'),
      verifiedAgainst: String(raw.provenance?.verifiedAgainst ?? 'documented-official-specs'),
      licenseOrOrigin: String(raw.provenance?.licenseOrOrigin ?? 'MagicArchive Core Knowledge'),
      authoritative: Boolean(raw.provenance?.authoritative ?? true)
    },
    mentalModel: String(raw.mentalModel),
    implementationPatterns: Array.isArray(raw.implementationPatterns) ? raw.implementationPatterns : [],
    alternativesAndCriteria: Array.isArray(raw.alternativesAndCriteria) ? raw.alternativesAndCriteria : [],
    examples: Array.isArray(raw.examples) ? raw.examples : [],
    antiPatterns: Array.isArray(raw.antiPatterns) ? raw.antiPatterns : [],
    performance: Array.isArray(raw.performance) ? raw.performance : [],
    testing: Array.isArray(raw.testing) ? raw.testing : [],
    limitations: String(raw.limitations),
    versionCompatibility: Array.isArray(raw.versionCompatibility) ? raw.versionCompatibility : [],
    technicalReferences: Array.isArray(raw.technicalReferences) ? raw.technicalReferences : []
  };
}

export function computeCompetencyHash(raw) {
  return hash(JSON.stringify(canonicalCompetencyPayload(raw)));
}

export function validateCompetencyRecord(record) {
  const errors = [];
  if (!record || typeof record !== 'object') {
    return { valid: false, errors: ['Record must be an object'], computedHash: null };
  }
  if (!VALID_LAYERS.has(record.layer)) {
    errors.push(`Invalid layer: ${record.layer}`);
  }
  for (const field of REQUIRED_META_FIELDS) {
    if (typeof record[field] !== 'string' || record[field].trim().length === 0) {
      errors.push(`Field "${field}" must be a non-empty string`);
    }
  }
  for (const field of REQUIRED_SUBSTANTIVE_FIELDS) {
    if (typeof record[field] !== 'string' || record[field].trim().length < 16) {
      errors.push(`Field "${field}" must have substantive text (>=16 chars)`);
    }
  }
  for (const field of REQUIRED_LIST_FIELDS) {
    if (!Array.isArray(record[field]) || record[field].length === 0) {
      errors.push(`Field "${field}" must be a non-empty array`);
    }
  }
  if (!record.provenance || typeof record.provenance.source !== 'string' || !record.provenance.source.trim()) {
    errors.push('Missing provenance.source');
  }
  const computedHash = computeCompetencyHash(record);
  const idOnlyHash = hash(`${record.id}:${record.version}`);
  const idV1Hash = hash(`${record.id}:v1`);
  if (!record.contentHash || !/^[a-f0-9]{64}$/.test(record.contentHash)) {
    errors.push('Missing or invalid SHA-256 contentHash');
  } else if (record.contentHash === idOnlyHash || record.contentHash === idV1Hash) {
    errors.push('contentHash hashes only identifier/version without real content');
  } else if (record.contentHash !== computedHash) {
    errors.push(`contentHash mismatch: expected ${computedHash}, got ${record.contentHash}`);
  }
  return { valid: errors.length === 0, errors, computedHash };
}

export function formatCompetencyMarkdown(comp) {
  const fmtList = (arr, renderItem) => arr.map(renderItem).join('\n');
  const lines = [
    '---',
    `id: ${comp.id}`,
    `layer: ${comp.layer}`,
    `version: ${comp.version}`,
    `contentHash: ${comp.contentHash}`,
    `provenance: ${comp.provenance.source}`,
    '---',
    '',
    `# ${comp.title}`,
    '',
    `- **ID:** \`${comp.id}\``,
    `- **Camada:** \`${comp.layer}\``,
    `- **Versão:** \`${comp.version}\``,
    `- **Hash SHA-256 do conteúdo:** \`${comp.contentHash}\``,
    `- **Procedência:** ${comp.provenance.source} (${comp.provenance.verifiedAgainst})`,
    `- **Compatibilidade:** ${comp.versionCompatibility.join('; ')}`,
    '',
    '## Resumo',
    comp.summary,
    '',
    '## Modelo Mental e Fundamentos',
    comp.mentalModel,
    '',
    '## Padrões e Estratégias de Implementação',
    fmtList(comp.implementationPatterns, p =>
      typeof p === 'string'
        ? `- ${p}`
        : `- **${p.name}:** ${p.guidance}${p.whenToUse ? ` _(Quando usar: ${p.whenToUse})_` : ''}`
    ),
    '',
    '## Alternativas e Critérios de Escolha',
    fmtList(comp.alternativesAndCriteria, a =>
      typeof a === 'string'
        ? `- ${a}`
        : `- **${a.option} vs ${a.alternative}:** ${a.criteria}`
    ),
    '',
    '## Exemplos',
    fmtList(comp.examples, ex =>
      typeof ex === 'string'
        ? `- ${ex}`
        : `### ${ex.title}\n${ex.description}\n\`\`\`${ex.language ?? 'text'}\n${ex.code}\n\`\`\``
    ),
    '',
    '## Antipadrões',
    fmtList(comp.antiPatterns, ap =>
      typeof ap === 'string'
        ? `- ${ap}`
        : `- **${ap.name}:** ${ap.risk} — *Correção:* ${ap.remedy}`
    ),
    '',
    '## Performance',
    fmtList(comp.performance, pf => `- ${pf}`),
    '',
    '## Testes e Verificação',
    fmtList(comp.testing, t => `- ${t}`),
    '',
    '## Limitações e Compatibilidade',
    comp.limitations,
    '',
    '## Referências Técnicas Confiáveis',
    fmtList(comp.technicalReferences, r =>
      typeof r === 'string' ? `- ${r}` : `- **${r.title}** (${r.source}): ${r.note ?? r.url ?? ''}`
    ),
    ''
  ];
  return lines.join('\n');
}

export function defineCompetency(raw) {
  const payload = canonicalCompetencyPayload(raw);
  const contentHash = computeCompetencyHash(payload);
  const record = {
    ...payload,
    contentHash,
    resolution: {
      uri: `grimoire://${payload.id}@${payload.version}`,
      mcpTool: 'ler_conhecimento',
      mcpSearchTool: 'buscar_conhecimento',
      retrievalMode: 'on_demand_sectioned',
      availableDuringMission: true
    },
    reuseStrategy: {
      mode: 'reference_by_id_and_hash',
      updatePolicy: 'bump_version_on_content_change',
      noDuplicationInSkillMd: true,
      cacheKey: `${payload.id}@${payload.version}:${contentHash.slice(0, 12)}`
    }
  };
  const check = validateCompetencyRecord(record);
  if (!check.valid) {
    throw new Error(`Invalid grimoire competency "${raw?.id}": ${check.errors.join('; ')}`);
  }
  const markdown = formatCompetencyMarkdown(record);
  return Object.freeze({
    ...record,
    bytes: Buffer.byteLength(markdown, 'utf8'),
    markdown
  });
}
