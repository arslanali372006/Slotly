import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiErrorState } from "../../components/feedback/ApiErrorState";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate, formatTime } from "../../lib/format";
import { getSalonDateKey } from "../../lib/time";
import { addCalendarDays } from "../customer/api";
import { useDayBookings, useServices, useStaffList } from "../salon/api";
import type { Booking } from "../salon/api";
import { BookingSheet } from "../salon/BookingSheet";
import { WalkInDialog } from "../salon/WalkInDialog";

const ALL = "all";

function BookingRow({
  booking,
  serviceName,
  onOpen,
}: {
  booking: Booking;
  serviceName: string;
  onOpen: () => void;
}) {
  const dim = booking.status === "cancelled" || booking.status === "no_show";
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`flex min-h-14 w-full items-center gap-3 rounded-card border border-line bg-surface px-3 py-2 text-start hover:bg-blush ${dim ? "opacity-60" : ""}`}
      >
        <span className="w-20 shrink-0 text-sm font-semibold tabular-nums">
          {formatTime(booking.start_at)}
        </span>
        <span className="grid min-w-0 flex-1">
          <span className="truncate font-medium">{booking.customer_name}</span>
          <span className="truncate text-sm text-muted">{serviceName}</span>
        </span>
        <Badge status={booking.status} />
      </button>
    </li>
  );
}

export default function CalendarPage() {
  const { t } = useTranslation();
  const today = getSalonDateKey(new Date());
  const [date, setDate] = useState(today);
  const [stylist, setStylist] = useState(ALL);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const bookings = useDayBookings(date);
  const services = useServices();
  const staff = useStaffList();

  const serviceById = useMemo(
    () => new Map((services.data ?? []).map((s) => [s.id, s])),
    [services.data],
  );
  const staffById = useMemo(
    () => new Map((staff.data ?? []).map((s) => [s.id, s])),
    [staff.data],
  );
  const visible = (bookings.data ?? []).filter(
    (b) => stylist === ALL || b.staff_id === stylist,
  );
  const groups = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const booking of visible) {
      map.set(booking.staff_id, [
        ...(map.get(booking.staff_id) ?? []),
        booking,
      ]);
    }
    return [...map.entries()];
  }, [visible]);
  const failed = bookings.error ?? services.error ?? staff.error;

  return (
    <div className="mx-auto grid max-w-4xl gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl font-semibold">
          {t("calendarPage.title")}
        </h1>
        <Button
          onClick={() => setWalkIn(true)}
          disabled={!services.data || !staff.data}
        >
          <Plus aria-hidden="true" className="size-4" />
          {t("calendarPage.walkIn")}
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-1 items-center gap-2 sm:flex-none">
          <Button
            variant="secondary"
            aria-label={t("calendarPage.previousDay")}
            onClick={() => setDate(addCalendarDays(date, -1))}
          >
            <ChevronLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
          </Button>
          <Input
            type="date"
            aria-label={t("calendarPage.pickDate")}
            className="min-w-0 flex-1 sm:w-44 sm:flex-none"
            value={date}
            onChange={(event) =>
              event.target.value && setDate(event.target.value)
            }
          />
          <Button
            variant="secondary"
            aria-label={t("calendarPage.nextDay")}
            onClick={() => setDate(addCalendarDays(date, 1))}
          >
            <ChevronRight
              aria-hidden="true"
              className="size-4 rtl:rotate-180"
            />
          </Button>
        </div>
        <Button
          variant="ghost"
          disabled={date === today}
          onClick={() => setDate(today)}
        >
          {t("calendarPage.today")}
        </Button>
        <div className="ms-auto w-full sm:w-52">
          <Select value={stylist} onValueChange={setStylist}>
            <SelectTrigger aria-label={t("calendarPage.stylistFilter")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>
                {t("calendarPage.allStylists")}
              </SelectItem>
              {(staff.data ?? []).map((member) => (
                <SelectItem key={member.id} value={member.id}>
                  {member.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <p className="text-sm font-medium text-muted" aria-live="polite">
        {formatDate(date)} ·{" "}
        {t("calendarPage.bookingsCount", { count: visible.length })}
      </p>

      {failed ? (
        <ApiErrorState
          error={failed}
          title={t("common.loadError")}
          onRetry={() => {
            void bookings.refetch();
            void services.refetch();
            void staff.refetch();
          }}
        />
      ) : bookings.isPending ? (
        <div className="grid gap-2" aria-busy="true">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : groups.length === 0 ? (
        <Card className="py-10 text-center text-muted">
          {t("calendarPage.empty")}
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {groups.map(([staffId, list]) => (
            <section
              key={staffId}
              className="grid content-start gap-2"
              aria-label={staffById.get(staffId)?.name}
            >
              <h2 className="font-heading text-lg font-semibold">
                {staffById.get(staffId)?.name ??
                  t("calendarPage.unknownStylist")}
              </h2>
              <ul className="grid gap-2">
                {list.map((booking) => (
                  <BookingRow
                    key={booking.id}
                    booking={booking}
                    serviceName={
                      serviceById.get(booking.service_id)?.name ??
                      t("calendarPage.unknownService")
                    }
                    onOpen={() => setSelected(booking)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <BookingSheet
        booking={selected}
        service={selected ? serviceById.get(selected.service_id) : undefined}
        staff={selected ? staffById.get(selected.staff_id) : undefined}
        onClose={() => setSelected(null)}
      />
      {walkIn && services.data && staff.data ? (
        <WalkInDialog
          open={walkIn}
          onOpenChange={setWalkIn}
          services={services.data}
          staff={staff.data}
          date={date < today ? today : date}
        />
      ) : null}
    </div>
  );
}
