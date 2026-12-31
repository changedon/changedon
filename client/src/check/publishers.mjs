// Where each publisher gives its own values. A source read anywhere else counts as a relay until it is added here.
const OWN = {
	'ai.robots.txt': ['raw.githubusercontent.com/ai-robots-txt/ai.robots.txt/'],
	'Australian Bureau of Statistics': ['data.api.abs.gov.au/'],
	'Bank of Canada': ['www.bankofcanada.ca/'],
	'Bank of England': ['www.bankofengland.co.uk/'],
	'Board of Governors of the Federal Reserve System': ['www.federalreserve.gov/'],
	'Bureau of the Fiscal Service': ['fiscal.treasury.gov/'],
	'Canada Revenue Agency': ['www.canada.ca/en/revenue-agency/'],
	'Department for Work and Pensions': ['www.gov.uk/'],
	Etalab: ['etalab.github.io/'],
	'European Central Bank': ['data-api.ecb.europa.eu/'],
	'European Commission (DG TAXUD)': ['ec.europa.eu/taxation_customs/'],
	'European Commission (Your Europe)': ['europa.eu/youreurope/'],
	Eurostat: ['ec.europa.eu/eurostat/'],
	'Federal Reserve Bank of New York': ['markets.newyorkfed.org/'],
	Google: ['developers.google.com/'],
	'HM Revenue & Customs': ['www.gov.uk/'],
	'Hong Kong Monetary Authority': ['api.hkma.gov.hk/'],
	INSEE: ['bdm.insee.fr/'],
	'Internal Revenue Service': ['www.irs.gov/'],
	'Internet Assigned Numbers Authority': ['data.iana.org/'],
	'Norges Bank': ['data.norges-bank.no/'],
	'Office for National Statistics': ['www.ons.gov.uk/'],
	Ofgem: ['www.ofgem.gov.uk/'],
	'Reserve Bank of Australia': ['www.rba.gov.au/'],
	'Revenue Commissioners': ['www.revenue.ie/'],
	Rijksoverheid: ['www.rijksoverheid.nl/'],
	'Service Public (DILA)': ['www.service-public.gouv.fr/', 'entreprendre.service-public.gouv.fr/'],
	'Sveriges riksbank': ['api.riksbank.se/'],
	'UK Government (GOV.UK)': ['www.gov.uk/'],
	'US Department of Labor': ['www.dol.gov/'],
	'US Department of the Treasury, Bureau of the Fiscal Service': ['api.fiscaldata.treasury.gov/'],
	'World Bank': ['api.worldbank.org/']
};
/** Series a publisher repeats from another one: Eurostat behind the first four, Statistics Canada behind the last; then the same ones under their names since 2026-12-29. */
const REPEATED = new Set(['bce-chomage-pays', 'bce-inflation-pays', 'bce-inflation-zone-euro', 'bce-taux-reference-long-terme-pays', 'ca-banque-inflation', 'ecb-unemployment-countries', 'ecb-inflation-countries', 'ecb-inflation-euro-area', 'ecb-reference-rates-long-term-countries', 'ca-bank-inflation']);

/** Whether a source is read at the publisher it names. */
export const isReadAtPublisher = ({ source, publisher, origin_url: origin }) =>
	!REPEATED.has(source) && Object.hasOwn(OWN, publisher ?? '') && OWN[publisher].some((address) => String(origin ?? '').startsWith(`https://${address}`));
