import { toast } from 'sonner';

/**
 * Copy a value to the clipboard with a toast notification.
 *
 * @param value - The text to copy
 * @returns True if the copy succeeded
 */
export async function copyToClipboard(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    toast.success('Copied to clipboard');
    return true;
  } catch {
    // Fallback: older browsers or insecure contexts
    try {
      const textArea = document.createElement('textarea');
      textArea.value = value;
      textArea.style.position = 'fixed';
      textArea.style.left = '-9999px';
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      toast.success('Copied to clipboard');
      return true;
    } catch {
      toast.error('Failed to copy to clipboard');
      return false;
    }
  }
}
