import { browserFileStore } from "@/lib/browser-file-store";

const { save: saveLocalVoiceover, load: loadLocalVoiceover, remove: deleteLocalVoiceover } = browserFileStore("brisk-voiceovers", "audio");

export { saveLocalVoiceover, loadLocalVoiceover, deleteLocalVoiceover };
