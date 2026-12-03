import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, PageHeader, Panel } from "@/components/guard/badges";
import { RouteError, RouteNotFound } from "@/components/guard/RouteFallbacks";
import { fmtDateTime, fmtDuration, JobStatusPill, JobTypePill } from "@/components/greenops/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { createJobFn } from "@/lib/greenops.functions";
import { JOB_TYPE_LABEL, JOB_TYPES, type JobType } from "@/lib/greenops/policy";
import { jobsQuery } from "@/lib/greenops/queries";

export const Route = createFileRoute("/_authenticated/pipeline-jobs")({
  head: () => ({
    meta: [
      { title: "Pipeline Jobs — Safeguard AIOps" },
      { name: "description", content: "Create CI/CD jobs and let the carbon-aware scheduler choose when they run." },
      { property: "og:title", content: "Pipeline Jobs — Safeguard AIOps" },
      { property: "og:description", content: "Create CI/CD jobs and let the carbon-aware scheduler choose when they run." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(jobsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: PipelineJobsPage,
});

/** Value for a datetime-local input, in the viewer's own time zone. */
function localInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function PipelineJobsPage() {
  const { data: jobs } = useSuspenseQuery(jobsQuery);
  const queryClient = useQueryClient();
  const create = useServerFn(createJobFn);

  const [name, setName] = useState("");
  const [type, setType] = useState<JobType>("nightly_build");
  const [duration, setDuration] = useState("45");
  const [energy, setEnergy] = useState("1.5");
  const [deadline, setDeadline] = useState(() => localInputValue(Date.now() + 18 * 3600_000));
  const [urgent, setUrgent] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      create({
        data: {
          name: name.trim(),
          type,
          urgency: urgent ? "urgent" : "normal",
          durationMinutes: Number(duration),
          energyKwh: Number(energy),
          deadline: new Date(deadline).toISOString(),
        },
      }),
    onSuccess: (result) => {
      toast.success(result.reason);
      setName("");
      void queryClient.invalidateQueries({ queryKey: ["greenops"] });
    },
    onError: () => toast.error("Could not create the job. Check the values and try again."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const minutes = Number(duration);
    const kwh = Number(energy);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      toast.error("Duration must be a whole number of minutes between 1 and 1440.");
      return;
    }
    if (!(kwh > 0) || kwh > 100000) {
      toast.error("Energy use must be more than 0 kWh.");
      return;
    }
    if (Number.isNaN(new Date(deadline).getTime())) {
      toast.error("Pick a deadline.");
      return;
    }
    mutation.mutate();
  }

  return (
    <>
      <PageHeader
        title="Pipeline Jobs"
        description="Add a job and the scheduler picks its start time straight away: urgent jobs and hotfixes run now, everything else waits for the cleanest window before its deadline."
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Panel title="New job" hint="Execution is simulated: no real pipeline is started">
          <form onSubmit={submit} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="job-name">Name</Label>
              <Input id="job-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="api nightly build" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="job-type">Type</Label>
              <Select value={type} onValueChange={(v) => setType(JOB_TYPES.find((t) => t === v) ?? "nightly_build")}>
                <SelectTrigger id="job-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {JOB_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {JOB_TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="job-duration">Duration (minutes)</Label>
                <Input id="job-duration" type="number" inputMode="numeric" min={1} max={1440} step={1} required value={duration} onChange={(e) => setDuration(e.target.value)} className="font-mono" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="job-energy">Energy use (kWh)</Label>
                <Input id="job-energy" type="number" inputMode="decimal" min={0.001} max={100000} step="any" required value={energy} onChange={(e) => setEnergy(e.target.value)} className="font-mono" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="job-deadline">Deadline</Label>
              <Input id="job-deadline" type="datetime-local" required value={deadline} onChange={(e) => setDeadline(e.target.value)} className="font-mono" />
              <p className="text-xs text-muted-foreground">The job must be finished by this time (your local time).</p>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <div className="min-w-0">
                <Label htmlFor="job-urgent">Urgent</Label>
                <p className="text-xs text-muted-foreground">Urgent jobs skip the wait and run immediately.</p>
              </div>
              <Switch id="job-urgent" checked={urgent} onCheckedChange={setUrgent} />
            </div>
            <Button type="submit" disabled={mutation.isPending}>
              <Plus /> {mutation.isPending ? "Scheduling…" : "Create job"}
            </Button>
          </form>
        </Panel>

        <Panel
          title="Jobs"
          hint={`${jobs.length} created`}
          action={
            <Button asChild variant="outline" size="sm">
              <Link to="/schedule">View schedule</Link>
            </Button>
          }
        >
          {jobs.length === 0 ? (
            <EmptyState title="No jobs yet" hint="Create a job on the left to see when the scheduler decides to run it." />
          ) : (
            <ul className="divide-y divide-border">
              {jobs.map((job) => (
                <li key={job.id} className="grid gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                    <p className="truncate font-medium">{job.name}</p>
                    <JobStatusPill status={job.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                    <JobTypePill type={job.job_type} urgent={job.urgency === "urgent"} />
                    <span className="font-mono">{fmtDuration(job.duration_minutes)}</span>
                    <span className="font-mono">{job.energy_kwh} kWh</span>
                    <span>Deadline {fmtDateTime(job.deadline)}</span>
                    {job.run ? <span>Start {fmtDateTime(job.run.planned_start)}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
