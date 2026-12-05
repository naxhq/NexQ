// Settings > Meeting > Speakers & People: whether voices are told apart (the Speakers card) and the
// people NexQ remembers by voice. Both used to sit at the bottom of Audio & Devices.

import { SpeakersCard } from "./SpeakersCard";
import { PeopleSection } from "./PeopleSection";
import { PEOPLE_SECTION_ID, SPEAKERS_CARD_ID } from "./settingsNav";

export function SpeakersPeopleSettings() {
  return (
    <div className="flex flex-col gap-4">
      <div id={SPEAKERS_CARD_ID}>
        <SpeakersCard />
      </div>
      <div id={PEOPLE_SECTION_ID}>
        <PeopleSection />
      </div>
    </div>
  );
}
