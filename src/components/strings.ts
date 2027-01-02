import type { Locale } from '../core/preferences'

export interface UiCopy {
  intonation: string
  removeCapo: string
  open: string
  harmonic: string
  fretted: string
  retuneOpen: string
  holdForCheck: string
  checkNote: string
  openHelp: string
  harmonicHelp: string
  frettedHelp: string
  muteForCheck: string
  releaseForCheck: string
  outOfRange: string
  centered: string
  flat: string
  sharp: string
  repeat: string
  repeatCheck: string
  appName: string
  screenStrings: string
  screenChromatic: string
  auto: string
  guided: string
  cancelGuide: string
  guideTune: string
  guideVerify: string
  guideDone: string
  guideMute: string
  guideHold: string
  guideRetune: string
  startListening: string
  stopListening: string
  cancelStart: string
  starting: string
  playAnyString: string
  choosePlayedString: string
  playSelectedString: string
  playANote: string
  quiet: string
  noise: string
  unclear: string
  tapAgainToEdit: string
  micDenied: string
  micMissing: string
  micUnavailable: string
  micBusy: string
  micStalled: string
  micClipping: string
  inTune: string
  checkOctave: string
  otherString: string
  keepTarget: string
  tighten: string
  loosen: string
  chromaticFlat: string
  chromaticSharp: string
  chromaticCentered: string
  stringWord: string
  capo: string
  noCapo: string
  openStrings: string
  tunings: string
  guitar: string
  bass: string
  ukulele: string
  violin: string
  viola: string
  cello: string
  doubleBass: string
  myTunings: string
  noCustomTunings: string
  saveCurrent: string
  saveHint: string
  namePlaceholder: string
  save: string
  close: string
  delete: string
  rename: string
  customName: string
  installHint: string
  settings: string
  concertPitch: string
  hertz: string
  concertPitchNotSaved: string
  language: string
  localeEn: string
  localeRu: string
  theme: string
  themeDark: string
  themeLight: string
  hapticTitle: string
  hapticBody: string
  noteSoundTitle: string
  noteSoundBody: string
  about: string
  aboutTitle: string
  aboutTagline: string
  aboutPrivacy: string
  aboutVersion: string
  aboutPrivacyLink: string
  privacyNotice: string
  privacyAgree: string
  aboutSupportLink: string
  aboutSourceLink: string
  analyticsTitle: string
  analyticsBody: string
  analyticsNotSaved: string
  analyticsOn: string
  analyticsOff: string
  reviewPrompt: string
  reviewAppStore: string
  reviewPlayStore: string
  pickNote: string
  octave: string
  done: string
}

const EN = {
  intonation: 'Intonation',
  removeCapo: 'Remove the capo for this check.',
  open: 'Open string',
  harmonic: 'Natural harmonic',
  fretted: 'Fretted note',
  retuneOpen: 'Tune the open string first (±8 ¢).',
  holdForCheck: 'Hold the note steady.',
  checkNote: 'Check the string and octave.',
  openHelp: 'Play the selected open string. Start without a capo.',
  harmonicHelp: 'Touch the string lightly over fret 12 and pluck it.',
  frettedHelp: 'Press just behind fret 12 using normal pressure and play.',
  muteForCheck: 'Mute the string',
  releaseForCheck: 'Let the note fade before the next step.',
  outOfRange: 'The octave is outside the supported range.',
  centered: 'Within ±8 ¢ at fret 12',
  flat: 'Flat at fret 12',
  sharp: 'Sharp at fret 12',
  repeat: 'Repeat to confirm',
  repeatCheck: 'Repeat check',

  appName: 'Anystring',
  screenStrings: 'Strings',
  screenChromatic: 'Chromatic',
  auto: 'Auto',
  guided: 'Guided',
  cancelGuide: 'Cancel',
  guideTune: 'Tune',
  guideVerify: 'Final check',
  guideDone: 'All strings verified',
  guideMute: 'Mute the previous string first',
  guideHold: 'Hold the note',
  guideRetune: 'Retune',
  startListening: 'Start tuning',
  stopListening: 'Stop',
  cancelStart: 'Cancel',
  starting: 'Starting microphone...',
  playAnyString: 'Play any string to begin',
  choosePlayedString: 'Tap the string you played',
  playSelectedString: 'Play the selected string',
  playANote: 'Play a note to begin',
  quiet: 'Too quiet. Move closer to the mic.',
  noise: 'Try a quieter spot.',
  unclear: 'Mute the other strings and play one note.',
  tapAgainToEdit: 'Tap a string to target it, tap again to change its note',
  micDenied: 'Microphone access denied. Allow it in settings and retry.',
  micMissing: 'No microphone found on this device.',
  micUnavailable: 'Microphone is unavailable.',
  micBusy: 'Microphone may be busy. Close other audio apps and retry.',
  micStalled: 'Microphone stopped. Tap “Start tuning” to retry.',
  micClipping: 'Too loud. Move the microphone farther away.',
  inTune: 'in tune',
  checkOctave: 'Check the octave',
  otherString: 'Check which string you played',
  keepTarget: 'Keep this target',
  tighten: 'too low — tighten',
  loosen: 'too high — loosen',
  chromaticFlat: 'flat — tune up',
  chromaticSharp: 'sharp — tune down',
  chromaticCentered: 'centered',
  stringWord: 'String',
  capo: 'Capo',
  noCapo: 'Off',
  openStrings: 'Edit and save open strings without the capo.',
  tunings: 'Tunings',
  guitar: 'Guitar',
  bass: 'Bass',
  ukulele: 'Ukulele',
  violin: 'Violin',
  viola: 'Viola',
  cello: 'Cello',
  doubleBass: 'Double bass',
  myTunings: 'My tunings',
  noCustomTunings: 'No saved tunings yet — edit a string, name it, then tap Save above.',
  saveCurrent: 'Save current tuning',
  saveHint: 'Name your tuning, then tap Save to add it under My tunings.',
  namePlaceholder: 'Tuning name',
  save: 'Save',
  close: 'Close',
  delete: 'Delete',
  rename: 'Rename',
  customName: 'Custom',
  installHint: 'Install this app: Share, then "Add to Home Screen"',
  settings: 'Settings',
  concertPitch: 'Concert pitch (A4)',
  hertz: 'Hz',
  concertPitchNotSaved:
    'Could not save concert pitch. The previous setting is still in use.',
  language: 'Language',
  localeEn: 'Eng',
  localeRu: 'Ru',
  theme: 'Theme',
  themeDark: 'Dark',
  themeLight: 'Light',
  hapticTitle: 'Vibration when in tune',
  hapticBody: 'A short pulse when a string reaches the note.',
  noteSoundTitle: 'Note sound',
  noteSoundBody: 'Play the note while you choose it.',
  about: 'About',
  aboutTitle: 'About Anystring',
  aboutTagline:
    'Free tuner for guitar, bass, ukulele, violin, viola, cello, and double bass with fully editable per-string tunings.',
  aboutPrivacy:
    'The microphone is only used while you are tuning. Audio is analysed on your device, never recorded and never uploaded. Your tunings stay in this app.',
  aboutVersion: 'Version',
  aboutPrivacyLink: 'Privacy policy',
  privacyNotice:
    'The privacy policy changed. After you agree, Anystring may send usage events with a hashed installation ID to TelemetryDeck. Audio and tuning names stay on this device. Turn statistics off in Settings.',
  privacyAgree: "I've read and agree",
  aboutSupportLink: 'Support and feedback',
  aboutSourceLink: 'Source code',
  analyticsTitle: 'Usage statistics',
  analyticsBody:
    'TelemetryDeck receives usage events with a hashed installation ID. No audio or custom tuning names.',
  analyticsNotSaved:
    'Could not save your choice. Statistics are off for this session. Check again after restarting.',
  analyticsOn: 'On',
  analyticsOff: 'Off',
  reviewPrompt:
    'Enjoying Anystring? A rating on the App Store or Google Play helps other players find it.',
  reviewAppStore: 'App Store',
  reviewPlayStore: 'Google Play',
  pickNote: 'Choose note',
  octave: 'Octave',
  done: 'Done',
} satisfies UiCopy

const RU = {
  intonation: 'Мензура',
  removeCapo: 'Для этой проверки снимите каподастр.',
  open: 'Открытая струна',
  harmonic: 'Флажолет',
  fretted: 'Зажатая нота',
  retuneOpen: 'Сначала настройте открытую струну (±8 ¢).',
  holdForCheck: 'Дайте ноте прозвучать ровно.',
  checkNote: 'Проверьте струну и октаву.',
  openHelp: 'Снимите каподастр и сыграйте выбранную открытую струну.',
  harmonicHelp: 'Слегка коснитесь струны над 12-м ладом и сыграйте флажолет.',
  frettedHelp: 'Зажмите струну на 12-м ладу с привычным усилием и сыграйте ноту.',
  muteForCheck: 'Заглушите струну',
  releaseForCheck: 'Дождитесь затухания звука перед следующим шагом.',
  outOfRange: 'Октава за пределами диапазона тюнера.',
  centered: '12-й лад в пределах ±8 ¢',
  flat: 'На 12-м ладу ниже нормы',
  sharp: 'На 12-м ладу выше нормы',
  repeat: 'Повторите для подтверждения',
  repeatCheck: 'Повторить замер',

  appName: 'Anystring',
  screenStrings: 'Струны',
  screenChromatic: 'Хроматика',
  auto: 'Авто',
  guided: 'По шагам',
  cancelGuide: 'Отмена',
  guideTune: 'Настройка',
  guideVerify: 'Проверка',
  guideDone: 'Все струны проверены',
  guideMute: 'Сначала заглушите предыдущую струну',
  guideHold: 'Удерживайте ноту',
  guideRetune: 'Подстройте',
  startListening: 'Начать настройку',
  stopListening: 'Стоп',
  cancelStart: 'Отмена',
  starting: 'Запуск микрофона...',
  playAnyString: 'Сыграйте любую струну, чтобы начать',
  choosePlayedString: 'Нажмите на струну, которую сыграли',
  playSelectedString: 'Сыграйте выбранную струну',
  playANote: 'Сыграйте ноту, чтобы начать',
  quiet: 'Тихо. Поднесите инструмент ближе к микрофону.',
  noise: 'Попробуйте найти место потише.',
  unclear: 'Приглушите остальные струны и сыграйте одну ноту.',
  tapAgainToEdit: 'Нажмите струну, чтобы выбрать её, и ещё раз — чтобы сменить ноту',
  micDenied: 'Нет доступа к микрофону. Разрешите его в настройках и повторите.',
  micMissing: 'На этом устройстве нет микрофона.',
  micUnavailable: 'Микрофон недоступен.',
  micBusy: 'Возможно, микрофон занят. Закройте другие аудиоприложения и повторите.',
  micStalled: 'Микрофон не отвечает. Нажмите «Начать настройку».',
  micClipping: 'Слишком громко. Отодвиньте микрофон подальше.',
  inTune: 'в строе',
  checkOctave: 'Проверьте октаву',
  otherString: 'Проверьте, какую струну вы сыграли',
  keepTarget: 'Оставить выбранную',
  tighten: 'низко — подтяните',
  loosen: 'высоко — ослабьте',
  chromaticFlat: 'ниже — подтяните',
  chromaticSharp: 'выше — ослабьте',
  chromaticCentered: 'в центре',
  stringWord: 'Струна',
  capo: 'Каподастр',
  noCapo: 'Нет',
  openStrings: 'Изменения и сохранение относятся к открытым струнам без каподастра.',
  tunings: 'Строи',
  guitar: 'Гитара',
  bass: 'Бас',
  ukulele: 'Укулеле',
  violin: 'Скрипка',
  viola: 'Альт',
  cello: 'Виолончель',
  doubleBass: 'Контрабас',
  myTunings: 'Мои строи',
  noCustomTunings:
    'Пока нет сохранённых строев — измените ноту струны, назовите строй и нажмите «Сохранить» выше.',
  saveCurrent: 'Сохранить текущий строй',
  saveHint: 'Назовите строй и нажмите «Сохранить», чтобы добавить его в «Мои строи».',
  namePlaceholder: 'Название строя',
  save: 'Сохранить',
  close: 'Закрыть',
  delete: 'Удалить',
  rename: 'Переименовать',
  customName: 'Custom',
  installHint: 'Установите приложение: «Поделиться», затем «На экран Домой»',
  settings: 'Настройки',
  concertPitch: 'Камертон (A4)',
  hertz: 'Гц',
  concertPitchNotSaved:
    'Не удалось сохранить частоту камертона. Действует прежнее значение.',
  language: 'Язык',
  localeEn: 'Eng',
  localeRu: 'Ru',
  theme: 'Тема',
  themeDark: 'Тёмная',
  themeLight: 'Светлая',
  hapticTitle: 'Вибрация при попадании',
  hapticBody: 'Короткий импульс, когда струна попадает в ноту.',
  noteSoundTitle: 'Звук нот',
  noteSoundBody: 'Проигрывать ноту в окне выбора ноты.',
  about: 'О приложении',
  aboutTitle: 'Об Anystring',
  aboutTagline:
    'Бесплатный тюнер для гитары, баса, укулеле, скрипки, альта, виолончели и контрабаса. Ноту каждой струны можно менять.',
  aboutPrivacy:
    'Микрофон работает только пока вы настраиваете. Звук анализируется на устройстве: он не записывается и никуда не отправляется. Ваши строи остаются в этом приложении.',
  aboutVersion: 'Версия',
  aboutPrivacyLink: 'Политика конфиденциальности',
  privacyNotice:
    'Политика конфиденциальности изменилась. После согласия Anystring может отправлять в TelemetryDeck события с хешем идентификатора установки. Звук и названия строев остаются на устройстве. Статистику можно выключить в настройках.',
  privacyAgree: 'Я прочитал и согласен',
  aboutSupportLink: 'Поддержка и отзывы',
  aboutSourceLink: 'Исходный код',
  analyticsTitle: 'Статистика использования',
  analyticsBody:
    'В TelemetryDeck отправляются события с хешем идентификатора установки. Без звука и названий ваших строев.',
  analyticsNotSaved:
    'Не удалось сохранить выбор. Статистика выключена на этот сеанс. Проверьте настройку после перезапуска.',
  analyticsOn: 'Вкл',
  analyticsOff: 'Выкл',
  reviewPrompt:
    'Нравится Anystring? Оценка в App Store или Google Play поможет другим музыкантам его найти.',
  reviewAppStore: 'App Store',
  reviewPlayStore: 'Google Play',
  pickNote: 'Выбор ноты',
  octave: 'Октава',
  done: 'Готово',
} satisfies UiCopy

export function copyFor(locale: Locale): UiCopy {
  return locale === 'ru' ? RU : EN
}

export const UI: UiCopy = EN
