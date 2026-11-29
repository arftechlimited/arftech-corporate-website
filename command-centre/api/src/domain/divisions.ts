export interface Division {
  id: string;
  number: string;
  name: string;
  summary: string;
}

export const DIVISIONS: readonly Division[] = [
  {
    id: "software-engineering-digital-platforms",
    number: "01",
    name: "Software Engineering & Digital Platforms",
    summary: "Web and mobile applications, custom software, APIs and digital product engineering.",
  },
  {
    id: "artificial-intelligence-automation",
    number: "02",
    name: "Artificial Intelligence & Automation",
    summary: "AI-enabled applications, assistants, workflow automation and intelligent information tools.",
  },
  {
    id: "cloud-enterprise-technology",
    number: "03",
    name: "Cloud & Enterprise Technology",
    summary: "SaaS, PaaS, cloud applications, hosting, integrations and enterprise workflows.",
  },
  {
    id: "ict-infrastructure-technology-supply",
    number: "04",
    name: "ICT Infrastructure & Technology Supply",
    summary: "ICT sourcing, procurement, installation, configuration and technical support.",
  },
  {
    id: "digital-commerce-business-solutions",
    number: "05",
    name: "Digital Commerce & Business Solutions",
    summary: "E-commerce, marketplaces, booking platforms and digital business tools.",
  },
  {
    id: "technology-consulting-project-delivery",
    number: "06",
    name: "Technology Consulting & Project Delivery",
    summary: "Technology strategy, transformation advisory, project management and implementation.",
  },
  {
    id: "digital-mobility-logistics-connected-services",
    number: "07",
    name: "Digital Mobility, Logistics & Connected Services",
    summary: "Logistics, transportation, mobility, travel and hospitality technology.",
  },
  {
    id: "technology-hubs-digital-enablement",
    number: "08",
    name: "Technology Hubs & Digital Enablement",
    summary: "Technology and business hubs, digital enablement, retail, education and healthcare solutions.",
  },
] as const;

export function divisionsVisibleTo(
  divisionIds: readonly string[],
  hasOrganisationWideAccess: boolean,
): Division[] {
  if (hasOrganisationWideAccess) return [...DIVISIONS];
  const allowed = new Set(divisionIds);
  return DIVISIONS.filter((division) => allowed.has(division.id));
}
