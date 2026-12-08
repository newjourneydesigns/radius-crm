import ResourcesClient from '../ResourcesClient';

export default async function CircleSummaryResourcePage(
  props: {
    params: Promise<{ ccbGroupId: string; slug: string }>;
  }
) {
  const params = await props.params;
  return <ResourcesClient slug={decodeURIComponent(params.slug ?? '')} />;
}
