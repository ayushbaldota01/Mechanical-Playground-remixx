export const LEAD_SCHEMA = {
  type: 'object',
  properties: {
    projectTitle: { type: 'string' },
    reply: { type: 'string' },
    teachingNote: { type: 'string' },
    simplestAlternative: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        summary: { type: 'string' },
        whyHardToBeat: { type: 'string' },
      },
      required: ['name', 'summary', 'whyHardToBeat'],
    },
    disproveChecks: {
      type: 'array',
      items: { type: 'string' },
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          prompt: { type: 'string' },
          why: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'prompt', 'why'],
      },
    },
    briefUpdate: {
      type: 'object',
      properties: {
        rawIdea: { type: 'string' },
        problem: { type: 'string' },
        primaryFunction: { type: 'string' },
        domain: { type: 'string' },
      },
      required: ['problem', 'primaryFunction', 'domain'],
    },
    laneRecommendations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            enum: ['cad_design', 'thermal_fluid_fea_cfd', 'manufacturing'],
          },
          active: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['id', 'active', 'reason'],
      },
    },
    mapPatch: {
      type: 'object',
      properties: {
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              type: {
                type: 'string',
                enum: [
                  'idea',
                  'problem',
                  'function',
                  'domain',
                  'lane',
                  'target',
                  'constraint',
                  'unknown',
                  'note',
                  'alternative',
                ],
              },
              title: { type: 'string' },
              summary: { type: 'string' },
              value: { type: 'string' },
              unit: { type: 'string' },
              basis: {
                type: 'string',
                enum: ['user_provided', 'sourced', 'assumed', 'unknown'],
              },
              laneId: {
                type: 'string',
                enum: ['cad_design', 'thermal_fluid_fea_cfd', 'manufacturing'],
              },
              sourceNote: { type: 'string' },
            },
            required: ['id', 'type', 'title', 'summary', 'basis'],
          },
        },
        edges: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              sourceId: { type: 'string' },
              targetId: { type: 'string' },
              label: { type: 'string' },
            },
            required: ['sourceId', 'targetId'],
          },
        },
      },
      required: ['nodes', 'edges'],
    },
    recommendResearch: { type: 'boolean' },
    readinessNote: { type: 'string' },
  },
  required: [
    'reply',
    'teachingNote',
    'questions',
    'briefUpdate',
    'laneRecommendations',
    'mapPatch',
    'readinessNote',
  ],
};

export const QUERY_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    queries: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['queries'],
};

export const RESEARCH_RANK_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          candidateId: { type: 'string' },
          method: { type: 'string' },
          keyResultWithConditions: { type: 'string' },
          limitation: { type: 'string' },
          whyItMatters: { type: 'string' },
          relatedDomain: { type: 'string' },
        },
        required: [
          'candidateId',
          'method',
          'keyResultWithConditions',
          'limitation',
          'whyItMatters',
        ],
      },
    },
  },
  required: ['summary', 'sources'],
};

export const SPECIALIST_SCHEMA = {
  type: 'object',
  properties: {
    lane: {
      type: 'string',
      enum: ['cad_design', 'thermal_fluid_fea_cfd', 'manufacturing'],
    },
    summary: { type: 'string' },
    keyQuestions: { type: 'array', items: { type: 'string' } },
    dataNeeded: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          item: { type: 'string' },
          expectedUnit: { type: 'string' },
          whyNeeded: { type: 'string' },
        },
        required: ['item', 'expectedUnit', 'whyNeeded'],
      },
    },
    risks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          risk: { type: 'string' },
          mechanism: { type: 'string' },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: ['risk', 'mechanism', 'severity'],
      },
    },
  },
  required: ['lane', 'summary', 'keyQuestions', 'dataNeeded', 'risks'],
};

export const REVIEWER_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['PASS', 'ISSUES'] },
    summary: { type: 'string' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          severity: { type: 'string', enum: ['critical', 'warning'] },
          category: {
            type: 'string',
            enum: ['units', 'invented_value', 'citation', 'risk', 'scope'],
          },
          targetId: { type: 'string' },
          description: { type: 'string' },
          suggestedFix: { type: 'string' },
        },
        required: ['id', 'severity', 'category', 'description', 'suggestedFix'],
      },
    },
    missingChecks: { type: 'array', items: { type: 'string' } },
  },
  required: ['verdict', 'summary', 'issues', 'missingChecks'],
};

export const DOCUMENTER_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    executiveSummary: { type: 'string' },
    markdownBrief: { type: 'string' },
  },
  required: ['title', 'executiveSummary', 'markdownBrief'],
};

export const PHASE2_CALCS_SCHEMA = {
  type: 'object',
  properties: {
    calculations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          purpose: { type: 'string' },
          domain: { type: 'string' },
          formula: { type: 'string' },
          resultUnit: { type: 'string' },
          angleConvention: { type: 'string', enum: ['rad', 'deg'] },
          comparison: { type: 'string', enum: ['<=', '<', '>=', '>', 'none'] },
          targetValue: { type: 'string' },
          targetUnit: { type: 'string' },
          targetLabel: { type: 'string' },
          inputs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                symbol: { type: 'string' },
                label: { type: 'string' },
                value: { type: 'string' },
                unit: { type: 'string' },
                basis: {
                  type: 'string',
                  enum: ['user_provided', 'sourced', 'assumed', 'unknown'],
                },
                sourceRef: { type: 'string' },
              },
              required: ['symbol', 'label', 'value', 'unit', 'basis'],
            },
          },
        },
        required: ['id', 'title', 'purpose', 'domain', 'formula', 'resultUnit', 'inputs'],
      },
    },
  },
  required: ['calculations'],
};

export const PHASE2_VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['GO', 'CHANGE', 'STOP'] },
    summary: { type: 'string' },
    baselineComparison: { type: 'string' },
    keyReasons: { type: 'array', items: { type: 'string' } },
    conceptChangeGuidance: { type: 'string' },
    citationsUsed: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'verdict',
    'summary',
    'baselineComparison',
    'keyReasons',
    'conceptChangeGuidance',
    'citationsUsed',
  ],
};
