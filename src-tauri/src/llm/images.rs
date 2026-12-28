//! Images attached to a question: the limits, and how each provider's API takes
//! them. Every function leaves a request without images exactly as it was.

use serde_json::{json, Value};

/// One image sent with a question (pasted into Ask). Mirrors the TypeScript
/// `ImageAttachment` in `src/lib/types.ts`.
#[derive(Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct ImageAttachment {
    /// `image/png`, `image/jpeg`, `image/gif` or `image/webp`.
    pub media_type: String,
    /// Base64 of the file, without a `data:` prefix.
    pub data: String,
}

/// The type and size only: a screenshot must never end up in a log.
impl std::fmt::Debug for ImageAttachment {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "ImageAttachment({}, {} base64 characters)", self.media_type, self.data.len())
    }
}

/// Most images one question can carry. Keep in step with `MAX_IMAGES` in
/// `src/lib/imageAttachments.ts`.
pub const MAX_IMAGES: usize = 3;
/// Longest base64 body accepted for one image: the API's 5 MB limit
/// (5_242_880). The frontend downsizes pasted images well below it
/// (`src/lib/imageAttachments.ts`); this is the safety net.
pub const MAX_IMAGE_BASE64_LEN: usize = 5_242_880;
/// Image types the Claude API takes. Keep in step with `ALLOWED_IMAGE_TYPES`
/// in `src/lib/imageAttachments.ts`.
pub const ALLOWED_IMAGE_TYPES: [&str; 4] = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/// Checks the images pasted into Ask before anything is sent: the frontend
/// checks the same limits, but the backend never trusts it.
pub fn validate_images(images: &[ImageAttachment]) -> Result<(), String> {
    if images.len() > MAX_IMAGES {
        return Err(format!("You can attach up to {MAX_IMAGES} images"));
    }
    for image in images {
        if !ALLOWED_IMAGE_TYPES.contains(&image.media_type.as_str()) {
            return Err("Only PNG, JPEG, GIF and WebP images can be attached".to_string());
        }
        if image.data.is_empty() {
            return Err("An attached image is empty".to_string());
        }
        if image.data.len() > MAX_IMAGE_BASE64_LEN {
            return Err("An attached image is larger than 5 MB".to_string());
        }
    }
    Ok(())
}

/// Whether a model reads images, as far as its provider says. Mirrors the
/// TypeScript `ImageSupport` in `src/lib/types.ts`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImageSupport {
    Reads,
    /// The provider lists what the model takes, and images are not in it.
    Blind,
    /// Nobody says: the image may still be tried.
    Unknown,
}

/// From an Ollama `/api/show` body: `capabilities` holds `vision`. Older
/// servers and some cloud models have no list, which says nothing.
pub fn support_from_ollama_show(body: &Value) -> ImageSupport {
    support_in(&body["capabilities"], "vision")
}

/// From one entry of a custom server's `/models` list: `input_modalities` as
/// OpenRouter writes it, or NVIDIA's `model_type: "vlm"`. Other servers say nothing.
pub fn support_from_model_entry(entry: &Value) -> ImageSupport {
    if entry["model_type"] == "vlm" {
        return ImageSupport::Reads;
    }
    support_in(&entry["architecture"]["input_modalities"], "image")
}

fn support_in(list: &Value, wanted: &str) -> ImageSupport {
    match list.as_array() {
        Some(items) if items.iter().any(|v| v == wanted) => ImageSupport::Reads,
        Some(items) if !items.is_empty() => ImageSupport::Blind,
        _ => ImageSupport::Unknown,
    }
}

/// The last user message of a request: the question the images belong to.
fn question(messages: &mut [Value]) -> Option<&mut Value> {
    messages.iter_mut().rev().find(|m| m["role"] == "user")
}

/// OpenAI-compatible `/chat/completions`: the text, then one `image_url` part
/// per image with the picture in a data URL.
pub fn attach_openai(messages: &mut [Value], images: &[ImageAttachment]) {
    if images.is_empty() {
        return;
    }
    let Some(message) = question(messages) else { return };
    let mut parts = vec![json!({ "type": "text", "text": message["content"] })];
    parts.extend(images.iter().map(|image| {
        json!({ "type": "image_url", "image_url": { "url": format!("data:{};base64,{}", image.media_type, image.data) } })
    }));
    message["content"] = Value::Array(parts);
}

/// Ollama's own `/api/chat`: the pictures in an `images` list next to the text.
pub fn attach_ollama(messages: &mut [Value], images: &[ImageAttachment]) {
    if images.is_empty() {
        return;
    }
    let Some(message) = question(messages) else { return };
    message["images"] = images.iter().map(|image| Value::String(image.data.clone())).collect();
}

/// Gemini `contents`: one `inline_data` part per image, before the text.
pub fn attach_gemini(contents: &mut [Value], images: &[ImageAttachment]) {
    if images.is_empty() {
        return;
    }
    let Some(parts) = question(contents).and_then(|m| m["parts"].as_array_mut()) else { return };
    let blobs = images.iter().map(|image| json!({ "inline_data": { "mime_type": image.media_type, "data": image.data } }));
    parts.splice(0..0, blobs);
}

/// Anthropic `messages`: see [`anthropic_content`].
pub fn attach_anthropic(messages: &mut [Value], images: &[ImageAttachment]) {
    if images.is_empty() {
        return;
    }
    let Some(message) = question(messages) else { return };
    let content = anthropic_content(message["content"].as_str().unwrap_or_default(), images);
    message["content"] = content;
}

/// The `content` of a Claude user message: the plain text without images, else
/// a list of blocks with the images first, then the text.
pub fn anthropic_content(text: &str, images: &[ImageAttachment]) -> Value {
    if images.is_empty() {
        return Value::String(text.to_string());
    }
    let mut blocks: Vec<Value> = images
        .iter()
        .map(|image| {
            json!({
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": image.media_type,
                    "data": image.data,
                },
            })
        })
        .collect();
    blocks.push(json!({ "type": "text", "text": text }));
    Value::Array(blocks)
}

/// `n` small images and the params that carry them, for the providers' body tests.
#[cfg(test)]
pub(crate) fn params_with_images(n: usize) -> super::provider::GenerationParams {
    let png = ImageAttachment { media_type: "image/png".into(), data: "AAAA".into() };
    super::provider::GenerationParams { images: vec![png; n], ..Default::default() }
}

/// For the live tests: params with the picture at `NEXQ_TEST_IMAGE`, and the text written in it (`NEXQ_TEST_CODE`).
#[cfg(test)]
pub(crate) fn live_image() -> (super::provider::GenerationParams, String) {
    use base64::Engine;
    let path = std::env::var("NEXQ_TEST_IMAGE").expect("NEXQ_TEST_IMAGE: path of a png, jpeg or webp");
    let media_type = format!("image/{}", path.rsplit('.').next().unwrap());
    let data = base64::engine::general_purpose::STANDARD.encode(std::fs::read(&path).unwrap());
    let images = vec![ImageAttachment { media_type, data }];
    let code = std::env::var("NEXQ_TEST_CODE").expect("NEXQ_TEST_CODE: the text in the picture");
    (super::provider::GenerationParams { images, temperature: Some(0.0), ..Default::default() }, code)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn two() -> Vec<ImageAttachment> {
        vec![
            ImageAttachment { media_type: "image/png".into(), data: "AAAA".into() },
            ImageAttachment { media_type: "image/jpeg".into(), data: "BBBB".into() },
        ]
    }

    fn conversation() -> Vec<Value> {
        vec![
            json!({ "role": "user", "content": "first" }),
            json!({ "role": "assistant", "content": "answer" }),
            json!({ "role": "user", "content": "What is this?" }),
        ]
    }

    #[test]
    fn openai_gets_the_text_then_data_urls_on_the_last_question_only() {
        let mut messages = conversation();
        attach_openai(&mut messages, &two());
        assert_eq!(messages[..2], conversation()[..2]);
        assert_eq!(
            messages[2]["content"],
            json!([
                { "type": "text", "text": "What is this?" },
                { "type": "image_url", "image_url": { "url": "data:image/png;base64,AAAA" } },
                { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,BBBB" } },
            ])
        );
    }

    #[test]
    fn ollama_gets_an_images_list_on_the_last_question_only() {
        let mut messages = conversation();
        attach_ollama(&mut messages, &two());
        assert_eq!(messages[..2], conversation()[..2]);
        assert_eq!(messages[2], json!({ "role": "user", "content": "What is this?", "images": ["AAAA", "BBBB"] }));
    }

    #[test]
    fn only_a_list_without_images_means_a_blind_model() {
        use ImageSupport::*;
        for (body, want) in [
            (json!({ "capabilities": ["completion", "vision"] }), Reads),
            (json!({ "capabilities": ["completion", "tools"] }), Blind),
            (json!({ "capabilities": [] }), Unknown),
            (json!({ "capabilities": null }), Unknown),
            (json!({}), Unknown),
        ] {
            assert_eq!(support_from_ollama_show(&body), want, "{body}");
        }
        for (entry, want) in [
            (json!({ "id": "m", "model_type": "vlm" }), Reads),
            (json!({ "id": "m", "model_type": "llm" }), Unknown),
            (json!({ "id": "m", "architecture": { "input_modalities": ["text", "image"] } }), Reads),
            (json!({ "id": "m", "architecture": { "input_modalities": ["text"] } }), Blind),
            (json!({ "id": "m" }), Unknown),
        ] {
            assert_eq!(support_from_model_entry(&entry), want, "{entry}");
        }
    }

    #[test]
    fn anthropic_gets_image_blocks_before_the_text_on_the_last_question_only() {
        let mut messages = conversation();
        attach_anthropic(&mut messages, &two());
        assert_eq!(messages[..2], conversation()[..2]);
        assert_eq!(
            messages[2]["content"],
            json!([
                { "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": "AAAA" } },
                { "type": "image", "source": { "type": "base64", "media_type": "image/jpeg", "data": "BBBB" } },
                { "type": "text", "text": "What is this?" },
            ])
        );
    }

    #[test]
    fn gemini_gets_inline_data_before_the_text_on_the_last_question_only() {
        let mut contents = vec![
            json!({ "role": "user", "parts": [{ "text": "first" }] }),
            json!({ "role": "model", "parts": [{ "text": "answer" }] }),
            json!({ "role": "user", "parts": [{ "text": "What is this?" }] }),
        ];
        let before = contents.clone();
        attach_gemini(&mut contents, &two());
        assert_eq!(contents[..2], before[..2]);
        assert_eq!(
            contents[2]["parts"],
            json!([
                { "inline_data": { "mime_type": "image/png", "data": "AAAA" } },
                { "inline_data": { "mime_type": "image/jpeg", "data": "BBBB" } },
                { "text": "What is this?" },
            ])
        );
    }

    #[test]
    fn without_images_nothing_changes() {
        let mut messages = conversation();
        attach_openai(&mut messages, &[]);
        attach_anthropic(&mut messages, &[]);
        attach_ollama(&mut messages, &[]);
        assert_eq!(messages, conversation());
        let mut contents = vec![json!({ "role": "user", "parts": [{ "text": "hi" }] })];
        attach_gemini(&mut contents, &[]);
        assert_eq!(contents, [json!({ "role": "user", "parts": [{ "text": "hi" }] })]);
    }

    #[test]
    fn debug_output_never_holds_the_picture() {
        let shown = format!("{:?}", two());
        assert!(shown.contains("image/png, 4 base64 characters"), "{shown}");
        assert!(!shown.contains("AAAA"), "{shown}");
    }

    #[test]
    fn validate_images_enforces_count_type_and_size() {
        let png = |data: &str| ImageAttachment { media_type: "image/png".into(), data: data.into() };
        assert!(validate_images(&[]).is_ok());
        assert!(validate_images(&[png("AAAA"), png("AAAA"), png("AAAA")]).is_ok());
        assert!(validate_images(&[png("A"), png("A"), png("A"), png("A")])
            .unwrap_err()
            .contains("up to 3"));
        let bmp = ImageAttachment { media_type: "image/bmp".into(), data: "AAAA".into() };
        assert!(validate_images(&[bmp]).unwrap_err().contains("PNG, JPEG"));
        let svg = ImageAttachment { media_type: "image/svg+xml".into(), data: "AAAA".into() };
        assert!(validate_images(&[svg]).is_err());
        assert!(validate_images(&[png("")]).unwrap_err().contains("empty"));
        let at_limit = "A".repeat(MAX_IMAGE_BASE64_LEN);
        assert!(validate_images(&[png(&at_limit)]).is_ok());
        let over = "A".repeat(MAX_IMAGE_BASE64_LEN + 1);
        assert!(validate_images(&[png(&over)]).unwrap_err().contains("5 MB"));
    }
}
