export const translations = {
  es: {
    loading: 'Cargando configuración y pistas.',

    // Menu
    file: 'Archivo',
    setlist: 'Setlist',
    pads: 'Pads',
    help: 'Ayuda',

    // File Menu
    importTracks: 'Importar Setlist',
    exportTracks: 'Exportar Setlist',
    preferences: 'Preferencias',
    remoteControl: 'Control Remoto',
    quit: 'Salir',

    // Settings
    fadeOutDuration: 'Duración de Fundido',
    theme: 'Tema',
    language: 'Idioma',
    lightMode: 'Claro',
    darkMode: 'Oscuro',
    audioOutputs: 'Salidas de Audio',
    padsOutput: 'Salida de Pads',
    metronomeOutput: 'Salida de Metrónomo',
    defaultOutput: 'Predeterminado',

    // Pads Settings
    addAudio: 'Agregar Pad',
    clearPads: 'Limpiar Pads',
    padsSettings: 'Confiuración de Pads',
    autoAssignPositionBasedShortcuts: 'Asignar atajos automáticamente según posición',

    // Metronome Settings
    metronomeSettings: 'Configuración de Metrónomo',
    volume: 'Volumen',
    metronomeShortcut: 'Atajo (Iniciar/Detener)',
    recordShortcut: 'Grabar Atajo',
    recordingShortcut: 'Presiona una tecla...',
    clearShortcut: 'Borrar',
    none: 'Ninguno',
    rhythmSettings: 'Ritmo y Compás',
    subdivision: 'Subdivisión',
    subdivisionOff: 'Ninguna',
    subdivisionDuple: 'Binaria',
    subdivisionTriplet: 'Tresillo',
    subdivisionQuadruple: 'Cuádruple',
    pulseMode: 'Modo de Pulso',
    pulseModeAuto: 'Auto',
    pulseModeBeat: 'Figura',
    pulseModeDotted: 'Con puntillo',
    pulseModeDottedHint: 'El modo con puntillo aplica a compases compuestos (ej. 6/8, 9/8, 12/8).',
    effectiveClickRate: 'Velocidad efectiva',
    clicksPerMin: 'clics/min',
    ticksPerMin: 'subdivisiones/min',
    grouping: 'Agrupación',
    accentPattern: 'Patrón de Acentos',
    resetAccents: 'Restablecer acentos',
    dottedOnlyAccents: 'Solo pulsos con puntillo',
    beatLabel: 'Pulso',
    beatLevelMute: 'Silenciado',
    beatLevelNormal: 'Normal',
    beatLevelSecondary: 'Acento secundario',
    beatLevelPrimary: 'Acento principal',
    frequency: 'Frecuencia (Tono)',
    decay: 'Decaimiento (Duración)',
    harmonics: 'Armónicos (Riqueza)',
    soundCustomization: 'Personalizar Sonido',
    accentSoundCustomization: 'Personalización de Acento',

    // About Menu
    about: 'Acerca de',
    version: 'Versión',
    author: 'Autor',
    copyright: 'Derechos de Autor',
    description: 'Aplicación de pads de audio para contextos de iglesia y adoración',

    // Context Menu
    editPad: 'EDITAR PAD',
    padName: 'NOMBRE',
    gain: 'GANANCIA',
    activeColor: 'COLOR',
    key: 'ATAJO',
    source: 'ARCHIVO',
    browse: 'Explorar',
    bpm: 'BPM',
    timeSignature: 'COMPÁS',
    stopPad: 'DETENER PAD',
    stoppingPad: 'DETENIENDO PAD',
    deletePad: 'ELIMINAR PAD',

    // AudioButton
    pad: 'PAD',
    ready: 'LISTO',
    fading: 'FUNDIENDO...',

    // Remote Connection
    remoteTitle: 'Control Remoto',
    remoteSubtitle: 'Conecta tu teléfono para controlar pads y metrónomo en vivo.',
    remoteDeviceLabel: 'Dispositivo',
    remoteDeviceIos: 'iOS',
    remoteDeviceAndroid: 'Android',
    remoteNetworkLabel: 'Red',
    remoteNetworkWifi: 'Wi-Fi (LAN)',
    remoteNetworkTailscale: 'Tailscale',
    remoteStatusAvailable: 'Disponible',
    remoteStatusUnavailable: 'No disponible',
    remoteScanQr: 'Escanea el código QR con la cámara de tu teléfono o abre la dirección.',
    remotePrimaryUrl: 'Dirección principal',
    remoteSecondaryUrl: 'Dirección alternativa',
    remoteCopyUrl: 'Copiar URL',
    remoteCopy: 'Copiar',
    remoteCopied: '¡Copiado!',
    remoteRefresh: 'Actualizar red',
    remoteRefreshing: 'Actualizando...',
    remoteUseDirectIp: 'Usar IP directa',
    remoteUseMdns: 'Usar .local',
    remoteHintIosWifi:
      'iOS resuelve direcciones .local de forma nativa en Safari. Si el router bloquea mDNS, usa la IP directa.',
    remoteHintIosWifiFallback:
      'Mostrando IPv4 directa como alternativa. Útil si el router bloquea tráfico mDNS (.local).',
    remoteHintAndroidWifi:
      'Los navegadores en Android suelen no resolver .local de forma fiable; se recomienda usar la IPv4 directa.',
    remoteHintAndroidWifiFallback:
      'Mostrando dirección .local opcional. Si no abre en Android, vuelve a la IP directa.',
    remoteHintTailscale:
      'Asegúrate de que tu teléfono también esté conectado a la misma tailnet de Tailscale.',
    remoteWifiUnavailableTitle: 'Sin red Wi-Fi / LAN detectada',
    remoteWifiUnavailableBody:
      'Conecta este equipo a una red Wi-Fi o Ethernet local y pulsa "Actualizar red".',
    remoteTailscaleUnavailableTitle: 'Tailscale no detectado en este equipo',
    remoteTailscaleUnavailableBody:
      'Inicia Tailscale y conéctate a tu tailnet en este equipo, luego pulsa "Actualizar red". Tu teléfono también debe estar en la misma tailnet.',
    remoteLoadingNetwork: 'Detectando interfaces de red...',
    remoteInterfaceLabel: 'Interfaz',
    remotePortLabel: 'Puerto'
  },
  en: {
    loading: 'Loading configuration and tracks.',

    // Menu
    file: 'File',
    setlist: 'Setlist',
    pads: 'Pads',
    help: 'Help',

    // File Menu
    importTracks: 'Import Setlist',
    exportTracks: 'Export Setlist',
    preferences: 'Preferences',
    remoteControl: 'Remote Control',
    quit: 'Quit',

    // Settings Modal
    fadeOutDuration: 'Fade Out Duration',
    theme: 'Theme',
    language: 'Language',
    lightMode: 'Light',
    darkMode: 'Dark',
    audioOutputs: 'Audio Outputs',
    defaultOutput: 'Default',
    padsOutput: 'Pads Output',
    metronomeOutput: 'Metronome Output',

    // Pads Settings
    addAudio: 'Add Pad',
    clearPads: 'Clear Pads',
    padsSettings: 'Pads Configuration',
    autoAssignPositionBasedShortcuts: 'Auto-assign position-based shortcuts',

    // Metronome Settings
    metronomeSettings: 'Metronome Configuration',
    volume: 'Volume',
    metronomeShortcut: 'Shortcut (Start/Stop)',
    recordShortcut: 'Record Shortcut',
    recordingShortcut: 'Press a key...',
    clearShortcut: 'Clear',
    none: 'None',
    rhythmSettings: 'Rhythm & Meter',
    subdivision: 'Subdivision',
    subdivisionOff: 'Off',
    subdivisionDuple: 'Duple',
    subdivisionTriplet: 'Triplet',
    subdivisionQuadruple: 'Quadruple',
    pulseMode: 'Pulse Mode',
    pulseModeAuto: 'Auto',
    pulseModeBeat: 'Beat',
    pulseModeDotted: 'Dotted',
    pulseModeDottedHint: 'Dotted pulse applies to compound meters (e.g. 6/8, 9/8, 12/8).',
    effectiveClickRate: 'Effective click rate',
    clicksPerMin: 'clicks/min',
    ticksPerMin: 'ticks/min',
    grouping: 'Grouping',
    accentPattern: 'Accent Pattern',
    resetAccents: 'Reset accents',
    dottedOnlyAccents: 'Dotted pulses only',
    beatLabel: 'Beat',
    beatLevelMute: 'Muted',
    beatLevelNormal: 'Normal',
    beatLevelSecondary: 'Secondary accent',
    beatLevelPrimary: 'Primary accent',
    frequency: 'Frequency (Pitch)',
    decay: 'Decay (Duration)',
    harmonics: 'Harmonics (Richness)',
    soundCustomization: 'Sound Customization',
    accentSoundCustomization: 'Accent Sound Customization',

    // About Modal
    about: 'About',
    version: 'Version',
    author: 'Author',
    copyright: 'Copyright',
    description: 'Audio pad application for church and worship contexts',

    // Context Menu
    editPad: 'EDIT PAD',
    padName: 'NAME',
    gain: 'GAIN',
    activeColor: 'COLOR',
    key: 'KEY',
    source: 'SOURCE',
    browse: 'Browse',
    bpm: 'BPM',
    timeSignature: 'TIME SIGNATURE',
    stopPad: 'STOP PAD',
    stoppingPad: 'STOPPING PAD',
    deletePad: 'DELETE PAD',

    // AudioButton
    pad: 'PAD',
    ready: 'READY',
    fading: 'FADING...',

    // Remote Connection
    remoteTitle: 'Remote Control',
    remoteSubtitle: 'Connect your phone to control pads and metronome live.',
    remoteDeviceLabel: 'Device',
    remoteDeviceIos: 'iOS',
    remoteDeviceAndroid: 'Android',
    remoteNetworkLabel: 'Network',
    remoteNetworkWifi: 'Wi-Fi (LAN)',
    remoteNetworkTailscale: 'Tailscale',
    remoteStatusAvailable: 'Available',
    remoteStatusUnavailable: 'Unavailable',
    remoteScanQr: 'Scan the QR code with your phone camera or open the URL directly.',
    remotePrimaryUrl: 'Primary URL',
    remoteSecondaryUrl: 'Fallback URL',
    remoteCopyUrl: 'Copy URL',
    remoteCopy: 'Copy',
    remoteCopied: 'Copied!',
    remoteRefresh: 'Refresh network',
    remoteRefreshing: 'Refreshing...',
    remoteUseDirectIp: 'Use direct IP',
    remoteUseMdns: 'Use .local',
    remoteHintIosWifi:
      'iOS resolves .local addresses natively in Safari. If the router blocks mDNS, use the direct IP.',
    remoteHintIosWifiFallback:
      'Showing direct IPv4 as fallback. Useful if the router blocks mDNS (.local) traffic.',
    remoteHintAndroidWifi:
      'Android browsers often do not resolve .local reliably; direct IPv4 is recommended.',
    remoteHintAndroidWifiFallback:
      'Showing optional .local address. If Android fails to load it, switch back to direct IP.',
    remoteHintTailscale: 'Make sure your phone is also connected to the same Tailscale tailnet.',
    remoteWifiUnavailableTitle: 'No Wi-Fi / LAN connection detected',
    remoteWifiUnavailableBody:
      'Connect this computer to a local Wi-Fi or Ethernet network and click "Refresh network".',
    remoteTailscaleUnavailableTitle: 'Tailscale not detected on this computer',
    remoteTailscaleUnavailableBody:
      'Start Tailscale and connect to your tailnet on this computer, then click "Refresh network". Your phone must also be connected to the same tailnet.',
    remoteLoadingNetwork: 'Detecting network interfaces...',
    remoteInterfaceLabel: 'Interface',
    remotePortLabel: 'Port'
  }
};
