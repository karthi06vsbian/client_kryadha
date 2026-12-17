import { useRef } from "react";

export const isRoom = (url: string) =>
  /^https:\/\/meet\.jit\.si\/Kryadha[a-f0-9]{40}$/.test(url);

export function MeetingRoom({
  link,
  title,
  host = false,
}: {
  link: string;
  title: string;
  host?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  if (!isRoom(link))
    return (
      <a href={link} target="_blank" rel="noopener noreferrer">
        Join meeting ↗
      </a>
    );
  function join() {
    if (!dialog.current || !frame.current) return;
    dialog.current.showModal();
    frame.current.src =
      link +
      "#config.startWithAudioMuted=true&config.startWithVideoMuted=true&config.disableDeepLinking=true";
  }
  return (
    <>
      <button className="cx-primary" type="button" onClick={join}>
        Join meeting
      </button>
      <small>
        Jitsi Meet ·{" "}
        {host
          ? "Sign in to Jitsi to start the room. Keep the room link private."
          : "The host needs to start the room first."}
      </small>
      <dialog
        className="cx-meet"
        aria-label={title}
        ref={dialog}
        onClose={() => frame.current?.removeAttribute("src")}
      >
        <div className="cx-meet-head">
          <div>
            <small>KRYADHA / JITSI MEET</small>
            <strong>{title}</strong>
          </div>
          <button type="button" onClick={() => dialog.current?.close()}>
            Leave meeting
          </button>
        </div>
        <iframe
          title="Jitsi Meet"
          ref={frame}
          allow="camera; microphone; display-capture; autoplay; fullscreen; clipboard-write; picture-in-picture"
          referrerPolicy="no-referrer"
          allowFullScreen
        />
        <div className="cx-meet-foot">
          <span>
            {host
              ? "Choose “I am the host” and sign in if prompted."
              : "Wait for the host if the room hasn’t started."}
          </span>
          <a href={link} rel="noopener noreferrer" target="_blank">
            Open in Jitsi ↗
          </a>
        </div>
      </dialog>
    </>
  );
}
