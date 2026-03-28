/**
 * Formats a date to Indian Standard Time (IST) 
 * Regardless of the browser's local timezone.
 */
export function formatToIST(dateInput: string | Date | number | undefined | null) {
    if (!dateInput) return "-";

    let dateToParse = dateInput;

    if (typeof dateInput === "string") {
        if (!dateInput.includes("Z") && !dateInput.includes("+") && !/ \d{4}$/.test(dateInput)) {
            dateToParse = dateInput.trim().replace(" ", "T");
            dateToParse += "Z";
        }
    }

    const date = new Date(dateToParse);
    if (isNaN(date.getTime())) return "-";

    return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    }).format(date).replace(/-/g, " ");
}
