export const V6_STATE_LABELS: Record<string, string> = {
  observed_not_acceptance: 'Observado (sem aceite final)',
  awaiting_cooperative_handoff: 'Aguardando handoff cooperativo no chat',
  cooperative_handoff_only: 'Handoff cooperativo (host sem despacho nativo)',
  skill_reference_only: 'Somente referência de skill (sem invocação)',
  native_verified: 'Execução nativa verificada no host',
  mock_verified: 'Simulação determinística (apenas teste)',
  sequential_single_specialist: 'Especialista único sequencial',
  unity_editor_unavailable: 'Editor Unity offline / CLI indisponível',
  editor_offline_static_only: 'Somente inspeção estática (Unity offline)',
  editor_compile_and_reload_verified: 'Compilação e recarga verificadas no Unity',
  ready_native_portal: 'Portal nativo pronto',
  ready_mcp_text_only: 'Modo MCP textual (Portal interativo indisponível)',
  incompatible_version: 'Versão incompatível entre MagicArchive e host',
  validated_archive: 'Arquivada após validação completa',
  unvalidated_archive: 'Arquivada sem validação (histórico preservado)',
  awaiting_human_graduation_approval: 'Aguardando aprovação humana para graduação',
  graduated_v2: 'Graduada para versão v2',
  rolled_back_to_v1: 'Revertida com segurança para v1'
};

export const V6_PROFILE_LABELS: Record<string, string> = {
  conservador: 'Autonomia: Conservadora',
  balanceado: 'Autonomia: Balanceada',
  autonomo_controlado: 'Autonomia: Controlada',
  economico: 'Eficiência: Econômica',
  maximo: 'Eficiência: Máxima'
};

export function formatV6State(code: string | null | undefined): string {
  if (!code) return 'Indisponível';
  return V6_STATE_LABELS[code] ?? code.replaceAll('_', ' ');
}

export interface FormattedActionError {
  title: string;
  detail: string;
  remediation: string;
  rawCode?: string;
}

export function formatActionError(raw: string): FormattedActionError {
  const msg = String(raw || '').trim();
  const upper = msg.toUpperCase();

  if (upper.includes('REVISION_CONFLICT') || upper.includes('CONFLICT')) {
    return {
      title: 'Conflito de revisão (CAS)',
      detail: 'Outro evento ou sessão alterou o estado antes desta ação.',
      remediation: 'Atualize os dados da Biblioteca e revise a versão atual antes de confirmar novamente.',
      rawCode: 'REVISION_CONFLICT'
    };
  }
  if (upper.includes('INDEPENDENT_REVIEWER_REQUIRED') || upper.includes('SELF_ACCEPTANCE')) {
    return {
      title: 'Revisão independente obrigatória',
      detail: 'O mesmo autor/principal não pode aprovar ou validar a própria entrega.',
      remediation: 'Solicite revisão de um guardião independente ou confirmação direta do usuário local.',
      rawCode: 'INDEPENDENT_REVIEWER_REQUIRED'
    };
  }
  if (upper.includes('ANTI_SIMULATION_BLOCKED')) {
    return {
      title: 'Evidência simulada bloqueada',
      detail: 'Vereditos simulados ou autoatestados não substituem evidência observada.',
      remediation: 'Execute um verificador canônico ou prova estática/reproduzível com hash verificado.',
      rawCode: 'ANTI_SIMULATION_BLOCKED'
    };
  }
  if (upper.includes('CAPABILITY_UNAVAILABLE') || upper.includes('UNITY_EDITOR')) {
    return {
      title: 'Capacidade de host indisponível',
      detail: msg,
      remediation: 'Verifique a saúde do host/Editor na Central de Diagnóstico ou use o fluxo cooperativo.',
      rawCode: 'CAPABILITY_UNAVAILABLE'
    };
  }
  if (upper.includes('POLICY_DENIED') || upper.includes('FORBIDDEN')) {
    return {
      title: 'Ação bloqueada pela política de segurança',
      detail: msg,
      remediation: 'Operações críticas exigem aprovação explícita do usuário local nesta sessão.',
      rawCode: 'POLICY_DENIED'
    };
  }
  return {
    title: 'Ação não concluída',
    detail: msg || 'Erro inesperado no serviço local.',
    remediation: 'Consulte Diagnóstico ou atualize o painel para conferir o estado real no Core.'
  };
}

export interface HonestActionButtonState {
  visible: boolean;
  disabled: boolean;
  label: string;
  reasonHint: string | null;
}

/**
 * Prevents placebo buttons in UI surfaces (BL02 / UI01-UI14):
 * never displays an interactive enabled control when required host or permission capability is unverified.
 */
export function buildActionButtonState({
  label,
  capabilityVerified,
  permissionGranted = true,
  unavailableReason
}: {
  label: string;
  capabilityVerified: boolean;
  permissionGranted?: boolean;
  unavailableReason?: string;
}): HonestActionButtonState {
  if (!permissionGranted) {
    return {
      visible: true,
      disabled: true,
      label,
      reasonHint: unavailableReason || 'Permissão revogada ou pendente de autorização do usuário local.'
    };
  }
  if (!capabilityVerified) {
    return {
      visible: true,
      disabled: true,
      label,
      reasonHint: unavailableReason || 'Capacidade não verificada neste ambiente (sem botão placebo).'
    };
  }
  return {
    visible: true,
    disabled: false,
    label,
    reasonHint: null
  };
}
