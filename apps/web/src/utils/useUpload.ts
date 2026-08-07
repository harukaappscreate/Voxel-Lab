import React from 'react';

interface UploadInput {
	file?: File;
	url?: string;
	base64?: string;
}

interface UploadResult {
	url?: string;
	mimeType?: string | null;
	error?: string;
}

interface UploadHookResult {
	loading: boolean;
}

function useUpload(): [(input: UploadInput) => Promise<UploadResult>, UploadHookResult] {
	const [loading, setLoading] = React.useState(false);
	const upload = React.useCallback(async (input: UploadInput): Promise<UploadResult> => {
		try {
			setLoading(true);
			if (input.file) {
				const reader = new FileReader();
				const dataUrl = await new Promise<string>((resolve, reject) => {
					reader.onload = () => resolve(reader.result as string);
					reader.onerror = reject;
					reader.readAsDataURL(input.file!);
				});
				return { url: dataUrl, mimeType: input.file.type || null };
			} else if (input.url) {
				return { url: input.url, mimeType: null };
			} else if (input.base64) {
				return { url: input.base64, mimeType: null };
			}
			throw new Error('No valid file input provided');
		} catch (uploadError) {
			if (uploadError instanceof Error) {
				return { error: uploadError.message };
			}
			return { error: 'Upload failed' };
		} finally {
			setLoading(false);
		}
	}, []);

	return [upload, { loading }];
}

export default useUpload;
