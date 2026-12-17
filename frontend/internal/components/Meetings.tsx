import { useQuery } from "@tanstack/react-query";
import { api, stamp } from "../lib/api";
import { usePortal } from "./ui";
import { MeetingRoom } from "../../shared/MeetingRoom";

type Call = {
  id: number;
  title: string;
  purpose: string;
  link: string;
  start: string;
  end: string;
  access: { project: { name: string } };
};
export function Meetings() {
  const { can, go } = usePortal();
  const admin = can("admin");
  const { data, error, isLoading } = useQuery({
    queryKey: ["meetings"],
    queryFn: () => api<Call[]>("/meetings"),
    refetchInterval: 15000,
  });
  return (
    <section className="cx">
      <div className="cx-line">
        <h1>Meetings</h1>
        {admin && (
          <button className="cx-primary" onClick={() => go("clients")}>
            Schedule with a client
          </button>
        )}
      </div>
      <p>
        {admin
          ? "Choose a client and project under Clients, then open Meetings to schedule or confirm a call."
          : "Confirmed calls for your projects appear here."}
      </p>
      {isLoading && <p>Loading meetings…</p>}
      {error && <p role="alert">{error.message}</p>}
      {data?.length === 0 && (
        <div className="cx-box">No upcoming meetings.</div>
      )}
      {data?.map((m) => (
        <article className="cx-box" key={m.id}>
          <small>{m.access.project.name}</small>
          <h3>{m.title}</h3>
          <p>
            {stamp(m.start)} – {stamp(m.end)}
          </p>
          <p>{m.purpose}</p>
          <MeetingRoom
            key={m.link}
            link={m.link}
            title={m.title}
            host={admin}
          />
        </article>
      ))}
    </section>
  );
}
