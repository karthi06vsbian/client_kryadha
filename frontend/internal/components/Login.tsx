import { useForm } from "react-hook-form";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  PanelsTopLeft,
  Building2,
  ShieldCheck,
  Compass,
  Network,
  Users,
  BriefcaseBusiness,
  ArrowLeft,
} from "lucide-react";
import { api } from "../lib/api";
import { Brand } from "./ui";
const roles = [
  ["ADMIN", "Admin", ShieldCheck],
  ["FOUNDER", "Founder", Compass],
  ["CHIEF", "Chief", Network],
  ["TEAM_LEADER", "Team Leader", Users],
  ["WORKER", "Worker", BriefcaseBusiness],
] as const;

export function Login({
  force = false,
  expired = false,
}: {
  force?: boolean;
  expired?: boolean;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [inside, enter] = useState(expired);
  const [role, choose] = useState<(typeof roles)[number]>();
  const [forgot, set] = useState(false),
    [show, see] = useState(false),
    [msg, say] = useState(
      expired ? "Your session expired. Sign in again." : "",
    );
  const {
    register,
    reset,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<{
    login: string;
    password: string;
    current: string;
    remember: boolean;
  }>();
  return (
    <div className="login">
      <aside>
        <Brand />
        <svg className="orbit" viewBox="0 0 700 700" role="presentation">
          {Array.from({ length: 74 }, (_, i) => (
            <ellipse
              key={i}
              cx={350 + 90 * Math.cos(i * 0.085)}
              cy={350 + 70 * Math.sin(i * 0.085)}
              rx={202 + 47 * Math.cos(i * 0.085)}
              ry="112"
              transform={"rotate(" + i * 2.45 + " 350 350)"}
              fill="none"
              stroke={i > 47 ? "#c3f2ff" : "#829aff"}
              strokeWidth="1"
              opacity=".84"
            />
          ))}
        </svg>
        <div>
          <div className="eyebrow">KRYADHA &nbsp; / &nbsp; R&amp;D LABS</div>
          <h1>Research, together.</h1>
          <p>One place for our people, projects and discoveries.</p>
        </div>
      </aside>
      <section>
        {!force && !role ? (
          <div className="portal-entry">
            <Brand />
            <div className="eyebrow">KRYADHA &nbsp; / &nbsp; MEMBER ACCESS</div>
            <h1>{inside ? "Choose your role" : "Team access"}</h1>
            <p>
              {inside
                ? "Select the role assigned to your account."
                : "Choose your portal to sign in."}
            </p>
            {expired && (
              <p role="status">Your session expired. Sign in again.</p>
            )}
            {inside ? (
              roles.map((item) => {
                const [id, name, Icon] = item;
                return (
                  <button
                    className="portal-choice"
                    key={id}
                    onClick={() => {
                      choose(item);
                      say("");
                    }}
                  >
                    <Icon />
                    {name}
                    <ArrowRight />
                  </button>
                );
              })
            ) : (
              <>
                <button
                  className="portal-choice"
                  disabled={!ready}
                  onClick={() => enter(true)}
                >
                  <PanelsTopLeft />
                  Internal Portal
                  <ArrowRight />
                </button>
                <a className="portal-choice" href="/client">
                  <Building2 /> Client Portal <ArrowRight />
                </a>
              </>
            )}
            {inside ? (
              <button className="link" onClick={() => enter(false)}>
                <ArrowLeft /> Back
              </button>
            ) : (
              <a className="link" href="/">
                <ArrowLeft /> Main website
              </a>
            )}
          </div>
        ) : (
          <form
            onSubmit={handleSubmit(async (data) => {
              try {
                if (forgot) {
                  say(
                    (
                      await api<{ message: string }>("/auth/forgot", {
                        login: data.login,
                      })
                    ).message,
                  );
                  return;
                }
                if (force) {
                  await api("/auth/password", {
                    password: data.password,
                    current: data.current,
                  });
                  location.replace("/admin");
                  return;
                }
                const u = await api<{ path: string }>("/auth/login", {
                  ...data,
                  role: role?.[0],
                });
                location.replace(u.path);
              } catch (e) {
                say((e as Error).message);
              }
            })}
          >
            <Brand />
            <div className="eyebrow">KRYADHA &nbsp; / &nbsp; MEMBER ACCESS</div>
            <h1>
              {force
                ? "Set a new password"
                : forgot
                  ? "Reset access"
                  : role?.[1] + " sign in"}
            </h1>
            <p>
              {force
                ? "Replace your temporary password to continue."
                : forgot
                  ? "Request a password reset from your administrator."
                  : "Sign in to your research workspace."}
            </p>
            {force ? (
              <label>
                Current password
                <input type="password" required {...register("current")} />
              </label>
            ) : (
              <label>
                Employee ID or username
                <input
                  required
                  placeholder="Enter your ID or username"
                  autoComplete="username"
                  {...register("login")}
                />
              </label>
            )}
            {!forgot && (
              <label>
                {force ? "New password" : "Password"}
                <div className="pass">
                  <input
                    type={show ? "text" : "password"}
                    required
                    minLength={force ? 12 : 1}
                    placeholder={
                      force ? "At least 12 characters" : "Enter your password"
                    }
                    autoComplete={force ? "new-password" : "current-password"}
                    {...register("password")}
                  />
                  <button
                    type="button"
                    aria-label="Show or hide password"
                    onClick={() => see(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </label>
            )}
            {!force && (
              <div className="between">
                {!forgot && (
                  <label className="check">
                    <input type="checkbox" {...register("remember")} />
                    Remember me
                  </label>
                )}
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    set(!forgot);
                    say("");
                  }}
                >
                  {forgot ? "Back to sign in" : "Forgot password?"}
                </button>
              </div>
            )}
            {msg && (
              <p role="status" className="feedback">
                {msg}
              </p>
            )}
            <button className="primary" disabled={isSubmitting}>
              {isSubmitting
                ? "Please wait…"
                : force
                  ? "Save password"
                  : forgot
                    ? "Request reset"
                    : "Sign in"}
              <ArrowRight />
            </button>
            {!force && (
              <button
                type="button"
                className="link change-role"
                onClick={() => {
                  reset();
                  choose(undefined);
                  set(false);
                  see(false);
                  say("");
                }}
              >
                Change role
              </button>
            )}
            <small className="security">
              <LockKeyhole />
              Authorized team members only
            </small>
          </form>
        )}
      </section>
    </div>
  );
}
