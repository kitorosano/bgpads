const es = {
  appBrand: 'BGPads',
  appTitle: 'BGPads Remote',
  appSubtitle: 'Control remoto para BGPads Desktop',

  desktopIpPlaceholder: 'IP del escritorio',

  connect: 'Conectar',
  disconnect: 'Desconectar',
  disconnecting: 'Desconectando...',
  connectionStatus: 'Estado de la conexión',

  startMetronome: 'Iniciar metrónomo',
  stopMetronome: 'Detener metrónomo',
  bpm: 'BPM',

  playing: 'Reproduciendo',
  fading: 'Fundiendo',

  statusDisconnected: 'Desconectado',
  statusConnecting: 'Conectando',
  statusConnected: 'Conectado',
  statusReconnecting: 'Reconectando',
  statusDisconnecting: 'Desconectando',

  editPads: 'Editar pads',
  finishEditing: 'Finalizar edición',
  addTonalPad: 'Agregar pad tonal',
  addingTonalPad: 'Agregando pad tonal...',
  movePad: 'Mover {name}',

  editPad: 'Editar pad',
  close: 'Cerrar',
  padName: 'Nombre',
  padColor: 'Color',
  customColor: 'Color personalizado',
  selectColor: 'Seleccionar color {color}',
  padVolume: 'Volumen',
  decreaseBpm: 'Disminuir BPM',
  increaseBpm: 'Aumentar BPM',
  saveChanges: 'Guardar cambios',
  savingChanges: 'Guardando cambios...',
  deletePad: 'Eliminar pad',
  deletingPad: 'Eliminando pad...',
  deleteActivePadHint:
    'No se puede eliminar un pad mientras está reproduciéndose o finalizando su reproducción.',
  confirmDeletePad: '¿Estás seguro de que querés eliminar el pad "{name}"?',
  noAvailableTonalKeys:
    'No hay tonalidades disponibles. Configurá un banco de pads tonales en BGPads Desktop.',
  dismissError: 'Descartar error',

  errorDisconnected: 'Sin conexión con BGPads Desktop.',
  errorConnectionClosed: 'Se perdió la conexión con BGPads Desktop.',
  errorCommandTimeout: 'BGPads Desktop no respondió a tiempo. Intentá de nuevo.',
  errorSendFailed: 'No se pudo enviar el comando a BGPads Desktop.',
  errorDesktopNotReady: 'BGPads Desktop todavía no está listo.',
  errorInvalidCommand: 'Comando inválido enviado a BGPads Desktop.',
  errorDuplicateRequest: 'La solicitud ya fue enviada.',
  errorTrackNotFound: 'Este pad ya no existe.',
  errorPlaybackFailed: 'No se pudo reproducir este pad.',
  errorPlaybackSuperseded: 'La reproducción fue reemplazada por otro pad.',
  errorInvalidTrackChanges: 'Cambios inválidos. Revisá los valores ingresados.',
  errorInvalidReorder: 'No se pudo reordenar el pad.',
  errorTrackActive: 'No se puede eliminar un pad mientras está reproduciéndose o fundiendo.',
  errorTonalBankNotConfigured:
    'Configurá un banco de pads tonales en BGPads Desktop antes de agregar uno.',
  errorTonalBankChanged: 'El banco de pads tonales cambió. Intentá de nuevo.',
  errorTonalKeyUnavailable: 'Esa tonalidad ya no está disponible.',
  errorTonalBankValidationFailed: 'No se pudo validar el banco de pads tonales en el escritorio.',
  errorCommandFailed: 'No se pudo completar la acción en BGPads Desktop.',
  errorUnknown: 'Ocurrió un error inesperado al comunicarse con BGPads Desktop.'
} as const;

export type TranslationKey = keyof typeof es;

const en: Record<TranslationKey, string> = {
  appBrand: 'BGPads',
  appTitle: 'BGPads Remote',
  appSubtitle: 'Remote control for BGPads Desktop',

  desktopIpPlaceholder: 'Desktop IP',

  connect: 'Connect',
  disconnect: 'Disconnect',
  disconnecting: 'Disconnecting...',
  connectionStatus: 'Connection status',

  startMetronome: 'Start metronome',
  stopMetronome: 'Stop metronome',
  bpm: 'BPM',

  playing: 'Playing',
  fading: 'Fading',

  statusDisconnected: 'Disconnected',
  statusConnecting: 'Connecting',
  statusConnected: 'Connected',
  statusReconnecting: 'Reconnecting',
  statusDisconnecting: 'Disconnecting',

  editPads: 'Edit pads',
  finishEditing: 'Finish editing',
  addTonalPad: 'Add tonal pad',
  addingTonalPad: 'Adding tonal pad...',
  movePad: 'Move {name}',

  editPad: 'Edit pad',
  close: 'Close',
  padName: 'Name',
  padColor: 'Color',
  customColor: 'Custom color',
  selectColor: 'Select color {color}',
  padVolume: 'Volume',
  decreaseBpm: 'Decrease BPM',
  increaseBpm: 'Increase BPM',
  saveChanges: 'Save changes',
  savingChanges: 'Saving changes...',
  deletePad: 'Delete pad',
  deletingPad: 'Deleting pad...',
  deleteActivePadHint: 'A pad cannot be deleted while it is playing or fading out.',
  confirmDeletePad: 'Are you sure you want to delete the pad "{name}"?',
  noAvailableTonalKeys:
    'No tonal keys available. Configure a tonal pad bank in BGPads Desktop.',
  dismissError: 'Dismiss error',

  errorDisconnected: 'Not connected to BGPads Desktop.',
  errorConnectionClosed: 'Connection to BGPads Desktop was lost.',
  errorCommandTimeout: 'BGPads Desktop did not respond in time. Please try again.',
  errorSendFailed: 'Could not send command to BGPads Desktop.',
  errorDesktopNotReady: 'BGPads Desktop is not ready yet.',
  errorInvalidCommand: 'Invalid command sent to BGPads Desktop.',
  errorDuplicateRequest: 'Duplicate command request.',
  errorTrackNotFound: 'This pad no longer exists.',
  errorPlaybackFailed: 'Could not play this pad.',
  errorPlaybackSuperseded: 'Playback was replaced by another pad.',
  errorInvalidTrackChanges: 'Invalid pad settings. Check the entered values.',
  errorInvalidReorder: 'Could not reorder the pad.',
  errorTrackActive: 'Cannot delete a pad while it is playing or fading out.',
  errorTonalBankNotConfigured:
    'Configure a tonal pad bank in BGPads Desktop before adding one.',
  errorTonalBankChanged: 'The tonal pad bank changed. Please try again.',
  errorTonalKeyUnavailable: 'That tonal key is no longer available.',
  errorTonalBankValidationFailed: 'Could not validate the tonal pad bank on desktop.',
  errorCommandFailed: 'Could not complete the action on BGPads Desktop.',
  errorUnknown: 'An unexpected error occurred while communicating with BGPads Desktop.'
};

export const translations = {
  es,
  en
} as const;
