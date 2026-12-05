import { buildUnifiedKnowledgeModel, projectProposalFromModel } from './knowledge-model.mjs';

export function composeGuildProposal(discovery, existingCatalog, opts = {}) {
  const model = buildUnifiedKnowledgeModel(discovery, existingCatalog, opts);
  return projectProposalFromModel(model);
}
