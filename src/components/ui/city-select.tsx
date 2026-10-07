import { FormControl } from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getCityOptions } from "@/lib/pakistan-cities";

interface CitySelectProps {
  value?: string | null;
  onValueChange: (value: string) => void;
  placeholder?: string;
  "data-testid"?: string;
  /** When false, skip FormControl wrapper (e.g. non-form filters). Default true. */
  withFormControl?: boolean;
  disabled?: boolean;
}

/** Pakistan cities dropdown; keeps legacy values not in the list so edits still work. */
export function CitySelect({
  value,
  onValueChange,
  placeholder = "Select city",
  "data-testid": testId,
  withFormControl = true,
  disabled,
}: CitySelectProps) {
  const cityOptions = getCityOptions();
  const currentCity = value || "";
  const options =
    currentCity && !cityOptions.some((c) => c.value === currentCity)
      ? [{ value: currentCity, label: currentCity }, ...cityOptions]
      : cityOptions;

  const trigger = (
    <SelectTrigger data-testid={testId} disabled={disabled}>
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
  );

  return (
    <Select
      onValueChange={onValueChange}
      value={currentCity || undefined}
      disabled={disabled}
    >
      {withFormControl ? <FormControl>{trigger}</FormControl> : trigger}
      <SelectContent className="max-h-60">
        {options.map((city) => (
          <SelectItem key={city.value} value={city.value}>
            {city.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
