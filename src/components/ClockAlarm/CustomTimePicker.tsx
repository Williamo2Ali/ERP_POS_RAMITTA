import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { TimePicker } from '@mui/x-date-pickers/TimePicker';

export default function CustomTimePicker() {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <div className="p-4">
        <TimePicker label="اختر الوقت" />
      </div>
    </LocalizationProvider>
  );
}