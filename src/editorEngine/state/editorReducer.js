export function createInitialEditorState() {
  return {
    clips: [], audioTracks: [], visualLayers: [], selectedVisualLayerId: null, selectedClipId: null, selectedAudioId: null,
    activeTool: "cut", selectedSubTool: "split", playheadMs: 0, durationMs: 0,
    undoStack: [], redoStack: [], exportStatus: "unavailable"
  };
}
function snapshot(state) {
  const { undoStack, redoStack, ...rest } = state;
  return rest;
}
function layoutClips(clips) {
  let cursor = 0;
  return clips.map(clip => {
    const next = { ...clip, timelineStartMs: cursor, timelineEndMs: cursor + Math.max(0, Number(clip.durationMs) || 0) };
    cursor = next.timelineEndMs;
    return next;
  });
}
function recalcDuration(clips) {
  return clips.reduce((sum, clip) => sum + Math.max(0, Number(clip.durationMs) || 0), 0);
}
function withUndo(state, patch) {
  return { ...state, ...patch, undoStack: [...state.undoStack, snapshot(state)], redoStack: [] };
}
export function editorReducer(state, action) {
  switch (action.type) {
    case "SET_TOOL": return { ...state, activeTool: action.tool, selectedSubTool: action.firstSubTool || null };
    case "SET_SUB_TOOL": return { ...state, selectedSubTool: action.subTool };
    case "SET_PLAYHEAD": return { ...state, playheadMs: Math.max(0, Math.min(Number(action.timeMs) || 0, state.durationMs || Number(action.timeMs) || 0)) };
    case "SELECT_VISUAL_LAYER": return { ...state, selectedVisualLayerId: action.id, selectedClipId: null, selectedAudioId: null };
    case "ADD_VISUAL_LAYER": return withUndo(state, { visualLayers: [...(state.visualLayers || []), action.layer], selectedVisualLayerId: action.layer.id, selectedClipId: null, selectedAudioId: null });
    case "UPDATE_VISUAL_LAYER": return withUndo(state, { visualLayers: (state.visualLayers || []).map(layer => layer.id === action.id ? { ...layer, ...action.patch } : layer) });
    case "REMOVE_VISUAL_LAYER": return withUndo(state, { visualLayers: (state.visualLayers || []).filter(layer => layer.id !== action.id), selectedVisualLayerId: null });
    case "SELECT_CLIP": return { ...state, selectedClipId: action.id, selectedAudioId: null, selectedVisualLayerId: null };
    case "SELECT_AUDIO": return { ...state, selectedAudioId: action.id, selectedClipId: null, selectedVisualLayerId: null };
    case "REORDER_CLIP": {
      const from = state.clips.findIndex(c => c.id === action.id);
      const to = Math.max(0, Math.min(state.clips.length - 1, from + action.direction));
      if (from < 0 || to === from) return state;
      const clips = state.clips.slice();
      const [moved] = clips.splice(from, 1);
      clips.splice(to, 0, moved);
      const laidOut = layoutClips(clips);
      return withUndo(state, { clips: laidOut, durationMs: recalcDuration(laidOut) });
    }
    case "ADD_CLIPS": {
      const clips = layoutClips([...state.clips, ...action.clips]);
      return withUndo(state, { clips, selectedClipId: action.clips[0]?.id || state.selectedClipId, durationMs: recalcDuration(clips) });
    }
    case "REPLACE_CLIP_WITH_SPLIT": {
      const index = state.clips.findIndex(c => c.id === action.id);
      if (index < 0) return state;
      const clips = layoutClips([...state.clips.slice(0,index), ...action.clips, ...state.clips.slice(index+1)]);
      return withUndo(state, { clips, selectedClipId: action.clips[0]?.id || null, durationMs: recalcDuration(clips) });
    }
    case "ADD_AUDIO_TRACKS":
      return withUndo(state, { audioTracks: [...state.audioTracks, ...action.tracks], selectedAudioId: action.tracks[0]?.id || state.selectedAudioId });
    case "UPDATE_CLIP": {
      const clips = layoutClips(state.clips.map(c => c.id === action.id ? { ...c, ...action.patch } : c));
      return withUndo(state, { clips, durationMs: recalcDuration(clips) });
    }
    case "UPDATE_AUDIO": return withUndo(state, { audioTracks: state.audioTracks.map(a => a.id === action.id ? { ...a, ...action.patch } : a) });
    case "REPLACE_AUDIO_WITH_SPLIT": {
      const index = state.audioTracks.findIndex(a => a.id === action.id);
      if (index < 0 || !Array.isArray(action.tracks) || action.tracks.length !== 2) return state;
      const audioTracks = [...state.audioTracks.slice(0,index), ...action.tracks, ...state.audioTracks.slice(index+1)];
      return withUndo(state, { audioTracks, selectedAudioId: action.tracks[0]?.id || null, selectedClipId: null });
    }
    case "REMOVE_AUDIO": return withUndo(state, { audioTracks: state.audioTracks.filter(a => a.id !== action.id), selectedAudioId: null });
    case "REMOVE_CLIP": {
      const clips = layoutClips(state.clips.filter(c => c.id !== action.id));
      return withUndo(state, { clips, selectedClipId: clips[0]?.id || null, durationMs: recalcDuration(clips) });
    }
    case "UNDO": {
      if (!state.undoStack.length) return state;
      const previous = state.undoStack[state.undoStack.length - 1];
      return { ...previous, undoStack: state.undoStack.slice(0,-1), redoStack: [...state.redoStack,snapshot(state)] };
    }
    case "REDO": {
      if (!state.redoStack.length) return state;
      const next = state.redoStack[state.redoStack.length - 1];
      return { ...next, redoStack: state.redoStack.slice(0,-1), undoStack: [...state.undoStack,snapshot(state)] };
    }
    default: return state;
  }
}
