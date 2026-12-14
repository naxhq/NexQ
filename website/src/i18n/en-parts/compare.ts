// Components/Compare.astro. src: README.md "How NexQ compares". Competitor cells: each vendor's own pages, read on 24 Nov 2026.
// Vendor names (Otter.ai, Granola, Krisp) and the NexQ counts are facts and are passed in as {a} {b} {c} {nexq} {stt} {llm}.
export const compare = {
  title: 'Your calls shouldn’t be a subscription.',
  lede: '{a}, {b} and {c} each come with their own engine. NexQ lets you pick your speech and AI providers, and run all of it on your own computer.',
  regionLabel: 'Comparison of {nexq} with {a}, {b} and {c}',
  caption: 'Checked Nov 2026',
  featureHeader: 'Feature',
  yes: 'Yes',
  no: 'No',
  note: 'Competitor details are from each vendor’s own pages on 24 November 2026 and change over time, so check each vendor’s own page. “Fully local option” for NexQ means choosing an on-device speech engine and a local model.',
  // Row labels, in table order.
  rows: {
    price: 'Price',
    openSource: 'Open source',
    noBot: 'Works without a meeting bot',
    local: 'Fully local option',
    providers: 'Speech engines / AI providers',
    localLlm: 'Local LLM',
    documents: 'Your own documents as context',
  },
  // Cells that are words, not Yes/No. Which cell of which row uses which is set in the component.
  cells: {
    free: 'Free',
    freePlan: 'Free plan, then paid',
    freeTrial: 'Free trial, then paid',
    desktopApp: 'Desktop app',
    paidPlan: 'Paid plan',
    fixed: 'Fixed',
    aiFromList: 'AI from a list',
    connectors: 'Connectors',
    inChat: 'In chat',
  },
};
