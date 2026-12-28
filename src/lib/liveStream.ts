import { useMeetingStore } from "../stores/meetingStore";
import type { StreamIdentity } from "./types";

type Owned = StreamIdentity & { request_id: string };

/** Each subscriber consumes its own copy of the native stream. A stop can
 * arrive before start while a provider prepares the prompt. It is final. */
export function liveStreamFor(meetingId: string) {
  const finished = new Set<string>();
  let disposed = false;
  const current = () => !disposed && useMeetingStore.getState().activeMeeting?.id === meetingId;
  const accepts = (event: StreamIdentity): event is Owned =>
    current() && event.meeting_id === meetingId && !!event.request_id && !finished.has(event.request_id);
  const finish = (event: StreamIdentity): event is Owned => {
    if (!accepts(event)) return false;
    finished.add(event.request_id);
    return true;
  };
  return { current, accepts, finish, dispose: () => { disposed = true; } };
}
