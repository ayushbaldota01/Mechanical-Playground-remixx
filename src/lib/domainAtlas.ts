import type { MapEdge, MapNode } from '../types/project';

export const HUB_NODE_ID = 'mech_hub';
export const DESIGNOS_NODE_ID = 'designos_locked';

export interface DomainAtlasSeed {
  nodes: MapNode[];
  edges: MapEdge[];
}

/**
 * Canonical mechanical engineering domain hubs and verified official open-access
 * portals, standards catalogues, course libraries, and patent search engines.
 * No fabricated papers, DOIs, or numbers are included.
 */
export function buildDomainAtlas(): DomainAtlasSeed {
  const nodes: MapNode[] = [
    // Center Hub
    {
      id: HUB_NODE_ID,
      type: 'center',
      title: 'Mechanical Engineer',
      summary:
        'Central hub connecting mechanical engineering domains, official reference portals, project requirements, and retrieved papers/patents.',
      basis: 'user_provided',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: true,
      locked: true,
    },
    // Locked DesignOS External Block
    {
      id: DESIGNOS_NODE_ID,
      type: 'designos',
      title: 'DesignOS',
      summary: 'Locked external block. Displayed for boundary awareness only — never modified.',
      basis: 'user_provided',
      phaseTag: 'phase3',
      x: 240,
      y: -160,
      editedByUser: true,
      locked: true,
    },

    // Core Domains (Inner Ring)
    {
      id: 'dom_thermo',
      type: 'domain',
      title: 'Thermodynamics & Heat',
      summary: 'Heat transfer, phase change, cold-start heating, thermal resistance, COP, energy balance.',
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: 'Core mechanical domain',
    },
    {
      id: 'dom_fluids',
      type: 'domain',
      title: 'Fluids & CFD',
      summary: 'Pipe flow, pumps, pressure drop, Reynolds regimes, cavitation, CFD boundary conditions.',
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: 'Core mechanical domain',
    },
    {
      id: 'dom_solids',
      type: 'domain',
      title: 'Solid Mechanics & FEA',
      summary: 'Stress, deflection, buckling, fatigue, vibration, joints, safety factors, FEA.',
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: 'Core mechanical domain',
    },
    {
      id: 'dom_cad',
      type: 'domain',
      title: 'CAD & Mechanisms',
      summary: 'Kinematics, packaging, linkages, bearings, sealing interfaces, clearance, assemblies.',
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: 'Core mechanical domain',
    },
    {
      id: 'dom_mfg',
      type: 'domain',
      title: 'Manufacturing & GD&T',
      summary: 'DFM, tolerances, machining, sheet metal, additive manufacturing, joining, unit cost.',
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: 'Core mechanical domain',
    },
    {
      id: 'dom_materials',
      type: 'domain',
      title: 'Materials Science',
      summary: 'Metals, polymers, composites, thermal conductivity, corrosion, chemical compatibility.',
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: 'Core mechanical domain',
    },
    {
      id: 'dom_controls',
      type: 'domain',
      title: 'Mechatronics & Control',
      summary: 'Sensors, actuators, PID loops, power electronics, instrumentation, test rigs.',
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: 'Core mechanical domain',
    },
    {
      id: 'dom_research',
      type: 'domain',
      title: 'Literature & Patents',
      summary: 'Peer-reviewed papers, public technical reports, preprints, open-access PDFs, prior art.',
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: 'Research & prior art domain',
    },
  ];

  // Official verified external resources attached to their domain(s)
  const resources: Array<{
    id: string;
    type: 'standard' | 'report' | 'paper' | 'patent';
    title: string;
    summary: string;
    url: string;
    note: string;
    domains: string[];
  }> = [
    // Thermodynamics & Heat
    {
      id: 'res_nist_webbook',
      type: 'standard',
      title: 'NIST Chemistry WebBook',
      summary: 'Authoritative thermophysical properties for fluids, fuels, and phase-change data.',
      url: 'https://webbook.nist.gov/chemistry/',
      note: 'NIST · Reference data',
      domains: ['dom_thermo', 'dom_fluids', 'dom_materials'],
    },
    {
      id: 'res_eng_toolbox_th',
      type: 'standard',
      title: 'Engineering ToolBox',
      summary: 'Quick engineering references for conductivity, specific heat, convection, and pipe losses.',
      url: 'https://www.engineeringtoolbox.com/',
      note: 'Reference portal',
      domains: ['dom_thermo', 'dom_fluids'],
    },
    {
      id: 'res_mit_ocw_me',
      type: 'standard',
      title: 'MIT OCW MechE',
      summary: 'Verified open MIT Mechanical Engineering courses covering thermo, fluids, solids, and control.',
      url: 'https://ocw.mit.edu/courses/mechanical-engineering/',
      note: 'MIT OCW · Open courses',
      domains: ['dom_thermo', 'dom_solids', 'dom_controls'],
    },
    {
      id: 'res_nptel_me',
      type: 'standard',
      title: 'NPTEL MechE Courses',
      summary: 'Open video lectures and syllabus notes across mechanical, thermal, design, and manufacturing topics.',
      url: 'https://nptel.ac.in/courses',
      note: 'NPTEL · Open courses',
      domains: ['dom_thermo', 'dom_mfg', 'dom_controls'],
    },

    // Fluids & CFD
    {
      id: 'res_openfoam',
      type: 'standard',
      title: 'OpenFOAM Documentation',
      summary: 'Open-source CFD solver guide for laminar, turbulent, heat-transfer, and multiphase simulations.',
      url: 'https://www.openfoam.com/',
      note: 'CFD solver · Open source',
      domains: ['dom_fluids', 'dom_thermo'],
    },
    {
      id: 'res_cfd_online',
      type: 'standard',
      title: 'CFD Online Wiki',
      summary: 'Community encyclopedia for turbulence models, meshing, y+, and boundary conditions.',
      url: 'https://www.cfd-online.com/Wiki/',
      note: 'CFD reference wiki',
      domains: ['dom_fluids'],
    },
    {
      id: 'res_nasa_ntrs',
      type: 'report',
      title: 'NASA NTRS Archive',
      summary: 'Public NASA Scientific & Technical Information reports across propulsion, fluids, thermal, and structures.',
      url: 'https://ntrs.nasa.gov/',
      note: 'NASA · Public reports',
      domains: ['dom_fluids', 'dom_thermo', 'dom_solids', 'dom_research'],
    },

    // Solid Mechanics & FEA
    {
      id: 'res_efunda',
      type: 'standard',
      title: 'eFunda Mechanics',
      summary: 'Structured formulas for beams, columns, torsion, stress concentrations, and springs.',
      url: 'https://www.efunda.com/',
      note: 'Engineering reference',
      domains: ['dom_solids', 'dom_cad'],
    },
    {
      id: 'res_asme_codes',
      type: 'standard',
      title: 'ASME Codes & Standards',
      summary: 'Pressure vessels, piping, GD&T (Y14.5), mechanical safety, and testing standards catalogue.',
      url: 'https://www.asme.org/codes-standards',
      note: 'ASME · Standards',
      domains: ['dom_solids', 'dom_mfg', 'dom_thermo'],
    },
    {
      id: 'res_calculix',
      type: 'standard',
      title: 'CalculiX Open FEA',
      summary: 'Open-source structural and thermal finite element solver documentation.',
      url: 'https://www.calculix.de/',
      note: 'FEA solver · Open source',
      domains: ['dom_solids'],
    },

    // CAD & Mechanisms
    {
      id: 'res_freecad',
      type: 'standard',
      title: 'FreeCAD Docs',
      summary: 'Open-source parametric 3D CAD documentation, part design, assemblies, and TechDraw.',
      url: 'https://www.freecad.org/',
      note: 'CAD · Open source',
      domains: ['dom_cad', 'dom_mfg'],
    },
    {
      id: 'res_mcmaster',
      type: 'standard',
      title: 'McMaster-Carr CAD',
      summary: 'Off-the-shelf fasteners, bearings, pumps, fittings, seals, and downloadable STEP files.',
      url: 'https://www.mcmaster.com/',
      note: 'COTS catalog & CAD',
      domains: ['dom_cad', 'dom_mfg'],
    },
    {
      id: 'res_grabcad',
      type: 'standard',
      title: 'GrabCAD Library',
      summary: 'Public reference 3D assemblies for studying packaging and existing mechanical layouts.',
      url: 'https://grabcad.com/library',
      note: 'Community CAD library',
      domains: ['dom_cad'],
    },

    // Manufacturing & GD&T
    {
      id: 'res_iso_std',
      type: 'standard',
      title: 'ISO Standards Catalogue',
      summary: 'International GPS tolerancing, thread, quality, material, and safety standards index.',
      url: 'https://www.iso.org/standards.html',
      note: 'ISO · Standards',
      domains: ['dom_mfg', 'dom_cad'],
    },
    {
      id: 'res_astm',
      type: 'standard',
      title: 'ASTM Standards',
      summary: 'Material testing procedures, alloy designations, fuel specs, and durability methods.',
      url: 'https://www.astm.org/',
      note: 'ASTM · Test standards',
      domains: ['dom_mfg', 'dom_materials'],
    },
    {
      id: 'res_protolabs_dfm',
      type: 'standard',
      title: 'Protolabs Design Guides',
      summary: 'Practical DFM rules for CNC machining, injection molding, sheet metal, and 3D printing.',
      url: 'https://www.protolabs.com/resources/design-tips/',
      note: 'DFM manufacturing guide',
      domains: ['dom_mfg'],
    },

    // Materials Science
    {
      id: 'res_matweb',
      type: 'standard',
      title: 'MatWeb Materials DB',
      summary: 'Searchable datasheets for metals, plastics, elastomers, and thermal/mechanical properties.',
      url: 'https://www.matweb.com/',
      note: 'Material datasheets',
      domains: ['dom_materials', 'dom_solids', 'dom_mfg'],
    },
    {
      id: 'res_azom',
      type: 'standard',
      title: 'AZoM Materials Portal',
      summary: 'Technical overviews of alloys, ceramics, coatings, corrosion, and selection trade-offs.',
      url: 'https://www.azom.com/',
      note: 'Materials knowledge base',
      domains: ['dom_materials'],
    },
    {
      id: 'res_asm',
      type: 'standard',
      title: 'ASM International',
      summary: 'Metals, heat treatment, failure analysis, and handbook index.',
      url: 'https://www.asminternational.org/',
      note: 'Metallurgy reference',
      domains: ['dom_materials', 'dom_mfg'],
    },

    // Controls & Mechatronics
    {
      id: 'res_ieee',
      type: 'paper',
      title: 'IEEE Xplore',
      summary: 'Control systems, sensors, power electronics, thermoelectric drivers, and robotics papers.',
      url: 'https://ieeexplore.ieee.org/',
      note: 'IEEE · Papers & standards',
      domains: ['dom_controls', 'dom_research'],
    },
    {
      id: 'res_sae',
      type: 'standard',
      title: 'SAE Mobility Standards',
      summary: 'Automotive fuel, cold-start, thermal management, and powertrain engineering standards.',
      url: 'https://www.sae.org/standards',
      note: 'SAE · Mobility standards',
      domains: ['dom_controls', 'dom_thermo', 'dom_fluids'],
    },
    {
      id: 'res_matlab_docs',
      type: 'standard',
      title: 'MathWorks Control Docs',
      summary: 'PID tuning, state-space modeling, thermal/fluid simulation, and signal processing references.',
      url: 'https://www.mathworks.com/help/',
      note: 'Modeling & simulation docs',
      domains: ['dom_controls'],
    },

    // Research & Prior Art
    {
      id: 'res_openalex',
      type: 'paper',
      title: 'OpenAlex Works',
      summary: 'Open scholarly index linking papers, authors, citations, DOIs, and open-access metadata.',
      url: 'https://openalex.org/',
      note: 'OpenAlex · Primary search',
      domains: ['dom_research', 'dom_thermo', 'dom_solids'],
    },
    {
      id: 'res_semantic',
      type: 'paper',
      title: 'Semantic Scholar',
      summary: 'AI-indexed academic paper database for citation graphs and engineering abstracts.',
      url: 'https://www.semanticscholar.org/',
      note: 'Semantic Scholar · Papers',
      domains: ['dom_research'],
    },
    {
      id: 'res_arxiv',
      type: 'paper',
      title: 'arXiv Physics & Eng',
      summary: 'Open-access preprints covering fluid dynamics, thermodynamics, controls, and robotics.',
      url: 'https://arxiv.org/',
      note: 'arXiv · Free preprints',
      domains: ['dom_research', 'dom_fluids'],
    },
    {
      id: 'res_unpaywall',
      type: 'paper',
      title: 'Unpaywall OA Finder',
      summary: 'Locates legal free open-access PDF copies of scholarly articles by DOI.',
      url: 'https://unpaywall.org/',
      note: 'Unpaywall · Legal OA PDFs',
      domains: ['dom_research'],
    },
    {
      id: 'res_google_patents',
      type: 'patent',
      title: 'Google Patents',
      summary: 'Search global patent filings, prior art, claims, and figures directly in browser.',
      url: 'https://patents.google.com/',
      note: 'Patent search portal',
      domains: ['dom_research', 'dom_cad', 'dom_mfg'],
    },
    {
      id: 'res_espacenet',
      type: 'patent',
      title: 'EPO Espacenet',
      summary: 'European Patent Office global prior-art search covering over 140 million patent documents.',
      url: 'https://worldwide.espacenet.com/',
      note: 'EPO · Patent search',
      domains: ['dom_research', 'dom_cad'],
    },
  ];

  const edges: MapEdge[] = [
    {
      id: `edge_${HUB_NODE_ID}_${DESIGNOS_NODE_ID}`,
      sourceId: HUB_NODE_ID,
      targetId: DESIGNOS_NODE_ID,
      label: 'locked boundary',
    },
  ];

  // Connect all core domains to Mechanical Engineer hub
  const domainIds = [
    'dom_thermo',
    'dom_fluids',
    'dom_solids',
    'dom_cad',
    'dom_mfg',
    'dom_materials',
    'dom_controls',
    'dom_research',
  ];
  for (const domId of domainIds) {
    edges.push({
      id: `edge_${HUB_NODE_ID}_${domId}`,
      sourceId: HUB_NODE_ID,
      targetId: domId,
    });
  }

  // Authentic cross-domain chords so the web reflects real mechanical engineering coupling
  const crossDomainLinks: Array<[string, string]> = [
    ['dom_thermo', 'dom_fluids'],
    ['dom_thermo', 'dom_materials'],
    ['dom_thermo', 'dom_controls'],
    ['dom_fluids', 'dom_cad'],
    ['dom_solids', 'dom_cad'],
    ['dom_solids', 'dom_materials'],
    ['dom_solids', 'dom_mfg'],
    ['dom_cad', 'dom_mfg'],
    ['dom_materials', 'dom_mfg'],
    ['dom_controls', 'dom_cad'],
    ['dom_research', 'dom_thermo'],
    ['dom_research', 'dom_fluids'],
    ['dom_research', 'dom_solids'],
  ];
  for (const [a, b] of crossDomainLinks) {
    edges.push({ id: `edge_${a}_${b}`, sourceId: a, targetId: b });
  }

  // Add resource nodes and attach each to its domain(s)
  for (const res of resources) {
    nodes.push({
      id: res.id,
      type: res.type,
      title: res.title,
      summary: res.summary,
      basis: 'sourced',
      phaseTag: 'phase1',
      x: 0,
      y: 0,
      editedByUser: false,
      sourceNote: res.note,
      sourceUrl: res.url,
    });
    for (const domId of res.domains) {
      edges.push({
        id: `edge_${domId}_${res.id}`,
        sourceId: domId,
        targetId: res.id,
      });
    }
  }

  return { nodes, edges };
}

/**
 * Matches a retrieved paper, report, standard, or patent title/abstract text
 * to one or more core engineering domain hub IDs so it attaches organically.
 */
export function matchDomainsForText(text: string): string[] {
  const lower = text.toLowerCase();
  const matched: string[] = [];
  const rules: Array<[string, RegExp]> = [
    ['dom_thermo', /therm|heat|peltier|cool|temp|cold[- ]?start|boiler|insul|radiat|convect|exchanger|fuel preheat/],
    ['dom_fluids', /fluid|pump|flow|pipe|valve|cfd|hydro|pressur|cavitat|nozzle|fan|air|aerodyn|diesel|fuel/],
    ['dom_solids', /stress|strain|fea|finite element|fatigue|buckl|structur|vibrat|shaft|beam|frame|load|torque|stiff/],
    ['dom_cad', /cad|kinemat|linkage|gear|mechanism|pedal|crank|seal|bearing|assembly|packaging|geometry/],
    ['dom_mfg', /manufactur|machin|cnc|weld|cast|mold|3d print|additive|tolerance|gd&t|cost|sheet metal|dfm/],
    ['dom_materials', /material|alloy|alumin|steel|polymer|composite|corros|coating|ceramic|thermal conductiv/],
    ['dom_controls', /control|sensor|pid|actuator|motor|battery|li-ion|power|electronic|instrument|thermoelectric/],
  ];
  for (const [domainId, pattern] of rules) {
    if (pattern.test(lower)) matched.push(domainId);
  }
  if (matched.length === 0) {
    matched.push('dom_research');
  } else if (!matched.includes('dom_research')) {
    matched.push('dom_research');
  }
  return matched;
}
