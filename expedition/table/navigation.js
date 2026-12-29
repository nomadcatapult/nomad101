'use strict';

(() => {
  const scenes = ['view', 'scene', 'card'];
  const overlay = ['panel', 'q', 'kind', 'group'];
  const fields = [...scenes, ...overlay];
  const panels = new Set(['search', 'mine']);

  function read() {
    const params = new URLSearchParams(location.search);
    const result = Object.fromEntries(fields.map(field => [field, params.get(field) || '']));
    if (result.panel === 'collection') result.view = 'book';
    if (!panels.has(result.panel)) for (const field of overlay) result[field] = '';
    return result;
  }

  function create({protectedRestore = () => false, captureScene, resumeScene, onPersist, showScene, showOverlay}) {
    let route = read();
    let returningFromClosedBook = false;
    const stateKey = 'nomadTableNavigation';
    const state = () => history.state?.[stateKey];

    function write(method, next, record, clearArticle = false) {
      // Local files can replace history at the same pathname. Browser settings may deny it.
      const url = new URL(location.href);
      if (clearArticle) url.searchParams.delete('article');
      for (const key of fields) {
        if (next[key]) url.searchParams.set(key, next[key]);
        else url.searchParams.delete(key);
      }
      try {
        history[method]({ ...history.state, [stateKey]: record }, '', url);
        return true;
      } catch { return false; }
    }

    function persist({returnedCard,closedArticle} = {}) {
      if (protectedRestore()) return;
      const scene = captureScene();
      // Commit only the finished return flight. Leave direct map links and browser
      // history traversal alone. A folded article must not reopen on reload.
      const landed = Boolean(returnedCard && route.view === 'map' && !route.panel &&
        scene.view === 'free' && scene.selected === returnedCard);
      if (landed) route = withScene({card:returnedCard});
      const closed = Boolean(closedArticle && route.card === closedArticle);
      write('replaceState', route, { parent: state()?.parent ?? false, scene }, landed || closed);
      onPersist?.(scene);
    }

    function transition(next, saved, changeScene, preserveBookPose = false, historyTraversal = false) {
      const changed = scenes.some(key => next[key] !== route[key]);
      route = next;
      if (!next.panel) showOverlay(next);
      if (changeScene || changed) showScene(next, saved, false, preserveBookPose, historyTraversal);
      if (next.panel) showOverlay(next);
    }

    function move(next, method, parent, changeScene = false, preserveBookPose = false) {
      const snapshot = protectedRestore() ? undefined : captureScene();
      if (method === 'pushState') persist();
      // article=1 requests this article on initial entry. Do not transfer
      // that instruction to a different card or the map's history entry.
      const clearArticle = changeScene && (next.card !== route.card || next.view === 'map');
      const written = write(method, next, {parent, scene: changeScene ? undefined : snapshot}, clearArticle);
      transition(next, undefined, changeScene, preserveBookPose);
      return written;
    }

    function withScene(next) {
      return Object.fromEntries(fields.map(key => [key, scenes.includes(key) ? next[key] || '' : '']));
    }

    function start() {
      const saved = state();
      if (protectedRestore()) {
        // The temporary route and camera must never become the next reload target.
        route = {...route, view:'', card:'', scene:'', panel:'', q:'', group:'', kind:''};
        write('replaceState', route, {parent:false});
        showScene(route, resumeScene?.(), true);
      } else {
        const previous = saved?.scene ?? (!route.card && !route.view && !route.scene && !route.panel ? resumeScene?.() : undefined);
        showScene(route, previous, true);
      }
      if (route.panel && !saved?.parent) {
        write('replaceState', withScene(route), {parent: false, scene: captureScene()});
        write('pushState', route, {parent: true, scene: captureScene()});
      }
      showOverlay(route);
      addEventListener('popstate', () => {
        const next = read();
        const preserveBookPose = returningFromClosedBook;
        returningFromClosedBook = false;
        transition(next, protectedRestore() ? undefined : state()?.scene, false, preserveBookPose, true);
      });
      addEventListener('pagehide', persist);
    }

    return {
      start,
      persist,
      open(panel) {
        if (!panels.has(panel) || route.panel === panel) return;
        move({...route, panel, q: '', kind: '', group: ''}, 'pushState', true);
      },
      close() {
        if (!route.panel) return;
        if (state()?.parent) history.back();
        else move(withScene(route), 'replaceState', false);
      },
      refine(filters) {
        if (!route.panel) return;
        route = {...route, ...filters};
        persist();
      },
      get canReturnPeriodic() {
        return route.view === 'periodic' && !route.panel && Boolean(state()?.parent);
      },
      returnPeriodic() {
        if (this.canReturnPeriodic) history.back();
      },
      go(destination) {
        if (destination.view === 'book' && route.view === 'book' && !route.panel) {
          showScene(route);
          return;
        }
        const parent=destination.view==='book' || (destination.view==='periodic' && destination.returnToReading===true);
        return move(withScene(destination), 'pushState', parent, true);
      },
      closeBook() {
        if (route.view !== 'book' || route.panel) return false;
        if (state()?.parent) {
          returningFromClosedBook = true;
          history.back();
        }
        else move(withScene({view:'desk'}), 'replaceState', false, true, true);
        return true;
      },
    };
  }

  window.NomadTableNavigation = {create};
})();
