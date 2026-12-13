export function createInitialEditorState() {
  return {
    clips: [],
    audioTracks: [],
    selectedClipId: null,
    selectedAudioId: null,
    activeTool: "cut",
    selectedSubTool: "split",
    playheadMs: 0,
    durationMs: 0,
    undoStack: [],
    redoStack: [],
    exportStatus: "unavailable"
  };
}

function snapshot(state) {
  const { undoStack, redoStack, ...rest } = state;
  return rest;
}

export function editorReducer(state, action) {
  switch (action.type) {
    case "SET_TOOL":
      return { ...state, activeTool: action.tool, selectedSubTool: action.firstSubTool || null };
    case "SET_SUB_TOOL":
      return { ...state, selectedSubTool: action.subTool };
    case "SET_PLAYHEAD":
      return { ...state, playheadMs: Math.max(0, Math.min(action.timeMs, state.durationMs || action.timeMs)) };
    case "ADD_CLIPS": {
      const next = [...state.clips, ...action.clips];
      return { ...state, undoStack: [...state.undoStack, snapshot(state)], redoStack: [], clips: next,
        durationMs: next.reduce((sum, clip) => sum + Math.max(0, clip.durationMs || 0), 0) };
    }
    case "ADD_AUDIO_TRACK":
      return { ...state, undoStack: [...state.undoStack, snapshot(state)], redoStack: [],
        audioTracks: [...state.audioTracks, action.track] };
    case "UPDATE_CLIP":
      return { ...state, undoStack: [...state.undoStack, snapshot(state)], redoStack: [],
        clips: state.clips.map(c => c.id === action.id ? { ...c, ...action.patch } : c) };
    case "REMOVE_CLIP": {
      const clips = state.clips.filter(c => c.id !== action.id);
      return { ...state, undoStack: [...state.undoStack, snapshot(state)], redoStack: [],
        clips, durationMs: clips.reduce((sum, c) => sum + Math.max(0, c.durationMs || 0), 0) };
    }
    case "UNDO": {
      if (!state.undoStack.length) return state;
      const previous = state.undoStack[state.undoStack.length - 1];
      return { ...previous, undoStack: state.undoStack.slice(0, -1), redoStack: [...state.redoStack, snapshot(state)] };
    }
    case "REDO": {
      if (!state.redoStack.length) return state;
      const next = state.redoStack[state.redoStack.length - 1];
      return { ...next, redoStack: state.redoStack.slice(0, -1), undoStack: [...state.undoStack, snapshot(state)] };
    }
    default:
      return state;
  }
}
