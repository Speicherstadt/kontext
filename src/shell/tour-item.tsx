import { useNavigate } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import { MenuItem } from "@/components/ui/menu";
import { restartTour } from "@/features/tour/seen";
import { m } from "@/paraglide/messages";

/** "Einführung" in the menus: the tour again, from the inbox where it points at most. */
export const TourItem = ({ user }: { user: string }) => {
  const navigate = useNavigate();
  return (
    <MenuItem
      onSelect={() => {
        void navigate({ to: "/mail" });
        restartTour(user);
      }}
    >
      <Compass size={16} /> {m.tour_open()}
    </MenuItem>
  );
};
