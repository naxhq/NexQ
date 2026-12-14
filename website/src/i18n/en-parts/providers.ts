// What each provider is, in one sentence, keyed by the provider's exact name in src/data/site.ts (names are not translated).
// Only providers with something to say have a note. The Your AI section shows the short versions (ai.shortNotes).
export const providers = {
  notes: {
    stt: {
    'Parakeet': 'Includes Orukeet, a multilingual model for 25 European languages.',
    'ORT Streaming': 'Includes Nemotron streaming, English or 28 languages.',
    'Whisper.cpp': 'Transcribes recordings only, not live calls.',
    'GigaAM': 'Streaming Russian and English.',
    'Windows Speech': 'No key, but the audio goes to Microsoft’s online speech service. Windows only, and only your side (the microphone).',
    'Web Speech': 'No key, but the audio goes to a cloud service. Your side (the microphone) only.',
    'Whisper API': 'OpenAI, or your own OpenAI-compatible server (for example faster-whisper on your machine).',
    'Azure MAI Streaming': 'Live transcription with Microsoft MAI-Transcribe-2-Streaming (public preview).',
    },
    llm: {
    'Custom endpoint': 'Any OpenAI-compatible server.',
    'Claude subscription': 'Your Claude Pro or Max plan, no API key.',
    'Codex subscription': 'OpenAI models through your ChatGPT plan, no API key.',
    'OpenCode': 'Beta, Windows only. Uses the provider accounts or keys you already gave OpenCode, with the models you pick. It keeps nothing of your meeting.',
    },
    translation: {
    'Your AI provider': 'Uses whichever AI provider you already set up.',
    'OPUS-MT': 'Offline models you download once.',
    },
  },
};
