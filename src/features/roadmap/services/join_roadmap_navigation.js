const popupParams = ['join', 'joinView', 'joinMethod', 'joinProject'];

// All discovery entry points select content in the existing Roadmap screen.
export function joinRoadmapSearch(search = '', { view } = {}) {
  const params = new URLSearchParams(search);
  const requested = params.get('requests') === 'sent' ? 'sent' : view || params.get('joinView');
  [...popupParams, 'q', 'page', 'status', 'domain', 'sort', 'stage', 'milestone', 'method', 'project', 'section', 'requests'].forEach((key) => params.delete(key));
  params.set('view', requested === 'sent' ? 'sent' : 'available');
  if (['activity', 'invitations', 'founder'].includes(requested)) params.set('section', 'invitations');
  return params.toString();
}

export function closeJoinRoadmapSearch(search = '') {
  const params = new URLSearchParams(search);
  popupParams.forEach((key) => params.delete(key));
  return params.toString();
}

export function legacyJoinRoadmapUrl(search = '') {
  const params = new URLSearchParams(search);
  return `/roadmap?${joinRoadmapSearch(search, { view: params.get('joinView') || params.get('view') })}`;
}
