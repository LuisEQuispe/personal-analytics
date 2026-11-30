export async function deliverCsv(csv: string, filename: string, _action: 'save' | 'share' = 'save'): Promise<{ status: 'download-requested' }> {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  try {
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename;
    document.body.appendChild(anchor);
    try { anchor.click(); } finally { anchor.remove(); }
  } finally { setTimeout(() => URL.revokeObjectURL(url), 60_000); }
  return { status: 'download-requested' };
}
