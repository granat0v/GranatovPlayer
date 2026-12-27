//! Программный рендер окна в PNG: нужен для скриншотов и проверки вёрстки
//! на машинах без OpenGL/DirectX (в том числе в CI).
//!
//! Мы забираем у egui тесселированные треугольники и рисуем их сами —
//! это ровно то, что показал бы экран.

use eframe::egui;
use egui::{epaint, ClippedPrimitive, Color32, Context, Pos2, Rect, TextureId};
use std::collections::HashMap;

struct Texture {
    width: usize,
    height: usize,
    pixels: Vec<Color32>,
}

pub fn render(app: &mut super::App, width: u32, height: u32, path: &str) -> Result<(), String> {
    render_with(width, height, path, |ctx| app.draw(ctx))
}

pub fn render_with(
    width: u32,
    height: u32,
    path: &str,
    mut paint: impl FnMut(&Context),
) -> Result<(), String> {
    let ctx = Context::default();
    ctx.set_pixels_per_point(1.0);
    crate::theme::install(&ctx);

    let mut textures: HashMap<TextureId, Texture> = HashMap::new();
    let mut buffer = vec![crate::theme::BG; (width * height) as usize];

    for pass in 0..3 {
        let raw = egui::RawInput {
            screen_rect: Some(Rect::from_min_size(
                Pos2::ZERO,
                egui::vec2(width as f32, height as f32),
            )),
            ..Default::default()
        };
        let output = ctx.run(raw, |ctx| paint(ctx));
        apply_textures(&mut textures, &output.textures_delta);
        let primitives = ctx.tessellate(output.shapes, 1.0);
        if pass == 2 {
            buffer.iter_mut().for_each(|pixel| *pixel = crate::theme::BG);
            rasterize(&mut buffer, width as usize, height as usize, &primitives, &textures);
        }
    }

    write_png(path, width as usize, height as usize, &buffer)
}

fn apply_textures(textures: &mut HashMap<TextureId, Texture>, delta: &epaint::textures::TexturesDelta) {
    for (id, image_delta) in &delta.set {
        let size = image_delta.image.size();
        let data = image_pixels(&image_delta.image);
        match image_delta.pos {
            None => {
                textures.insert(
                    *id,
                    Texture {
                        width: size[0],
                        height: size[1],
                        pixels: data,
                    },
                );
            }
            Some([x, y]) => {
                if let Some(texture) = textures.get_mut(id) {
                    for row in 0..size[1] {
                        for column in 0..size[0] {
                            let index = row * size[0] + column;
                            let (tx, ty) = (x + column, y + row);
                            if tx < texture.width && ty < texture.height {
                                texture.pixels[ty * texture.width + tx] = data[index];
                            }
                        }
                    }
                }
            }
        }
    }
    for id in &delta.free {
        textures.remove(id);
    }
}

fn image_pixels(image: &egui::ImageData) -> Vec<Color32> {
    match image {
        egui::ImageData::Color(color) => color.pixels.clone(),
        egui::ImageData::Font(font) => font.srgba_pixels(None).collect(),
    }
}

fn rasterize(
    buffer: &mut [Color32],
    width: usize,
    height: usize,
    primitives: &[ClippedPrimitive],
    textures: &HashMap<TextureId, Texture>,
) {
    for primitive in primitives {
        let mesh = match &primitive.primitive {
            epaint::Primitive::Mesh(mesh) => mesh,
            epaint::Primitive::Callback(_) => continue,
        };
        let texture = textures.get(&mesh.texture_id);
        let clip = primitive.clip_rect;

        for triangle in mesh.indices.chunks_exact(3) {
            let v0 = &mesh.vertices[triangle[0] as usize];
            let v1 = &mesh.vertices[triangle[1] as usize];
            let v2 = &mesh.vertices[triangle[2] as usize];

            let min_x = v0.pos.x.min(v1.pos.x).min(v2.pos.x).max(clip.min.x).max(0.0);
            let min_y = v0.pos.y.min(v1.pos.y).min(v2.pos.y).max(clip.min.y).max(0.0);
            let max_x = v0
                .pos
                .x
                .max(v1.pos.x)
                .max(v2.pos.x)
                .min(clip.max.x)
                .min(width as f32 - 1.0);
            let max_y = v0
                .pos
                .y
                .max(v1.pos.y)
                .max(v2.pos.y)
                .min(clip.max.y)
                .min(height as f32 - 1.0);
            if max_x < min_x || max_y < min_y {
                continue;
            }

            let area = (v1.pos.x - v0.pos.x) * (v2.pos.y - v0.pos.y)
                - (v2.pos.x - v0.pos.x) * (v1.pos.y - v0.pos.y);
            if area.abs() < 1e-6 {
                continue;
            }

            let (x_from, x_to) = (min_x.floor() as isize, max_x.ceil() as isize);
            let (y_from, y_to) = (min_y.floor() as isize, max_y.ceil() as isize);

            for y in y_from..=y_to {
                for x in x_from..=x_to {
                    if x < 0 || y < 0 || x as usize >= width || y as usize >= height {
                        continue;
                    }
                    let point = Pos2::new(x as f32 + 0.5, y as f32 + 0.5);
                    let w0 = ((v1.pos.x - point.x) * (v2.pos.y - point.y)
                        - (v2.pos.x - point.x) * (v1.pos.y - point.y))
                        / area;
                    let w1 = ((v2.pos.x - point.x) * (v0.pos.y - point.y)
                        - (v0.pos.x - point.x) * (v2.pos.y - point.y))
                        / area;
                    let w2 = 1.0 - w0 - w1;
                    if w0 < -0.0005 || w1 < -0.0005 || w2 < -0.0005 {
                        continue;
                    }
                    let (w0, w1, w2) = (w0.max(0.0), w1.max(0.0), w2.max(0.0));

                    let mut color = mix_color(v0.color, v1.color, v2.color, w0, w1, w2);
                    if let Some(texture) = texture {
                        let u = v0.uv.x as f32 * w0 + v1.uv.x as f32 * w1 + v2.uv.x as f32 * w2;
                        let v = v0.uv.y as f32 * w0 + v1.uv.y as f32 * w1 + v2.uv.y as f32 * w2;
                        let texel = sample(texture, u, v);
                        color = multiply(color, texel);
                    }
                    let index = y as usize * width + x as usize;
                    buffer[index] = over(color, buffer[index]);
                }
            }
        }
    }
}

fn mix_color(a: Color32, b: Color32, c: Color32, wa: f32, wb: f32, wc: f32) -> Color32 {
    let channel = |x: u8, y: u8, z: u8| {
        (x as f32 * wa + y as f32 * wb + z as f32 * wc)
            .round()
            .clamp(0.0, 255.0) as u8
    };
    Color32::from_rgba_premultiplied(
        channel(a.r(), b.r(), c.r()),
        channel(a.g(), b.g(), c.g()),
        channel(a.b(), b.b(), c.b()),
        channel(a.a(), b.a(), c.a()),
    )
}

fn sample(texture: &Texture, u: f32, v: f32) -> Color32 {
    if texture.width == 0 || texture.height == 0 {
        return Color32::WHITE;
    }
    let x = (u * texture.width as f32).floor().clamp(0.0, texture.width as f32 - 1.0) as usize;
    let y = (v * texture.height as f32)
        .floor()
        .clamp(0.0, texture.height as f32 - 1.0) as usize;
    texture.pixels[y * texture.width + x]
}

fn multiply(a: Color32, b: Color32) -> Color32 {
    let scale = |x: u8, y: u8| ((x as u32 * y as u32) / 255) as u8;
    Color32::from_rgba_premultiplied(
        scale(a.r(), b.r()),
        scale(a.g(), b.g()),
        scale(a.b(), b.b()),
        scale(a.a(), b.a()),
    )
}

fn over(source: Color32, destination: Color32) -> Color32 {
    let alpha = source.a() as u32;
    let keep = 255 - alpha;
    let channel = |src: u8, dst: u8| -> u8 {
        ((src as u32) + (dst as u32 * keep) / 255).min(255) as u8
    };
    Color32::from_rgba_premultiplied(
        channel(source.r(), destination.r()),
        channel(source.g(), destination.g()),
        channel(source.b(), destination.b()),
        255,
    )
}

fn write_png(path: &str, width: usize, height: usize, buffer: &[Color32]) -> Result<(), String> {
    let file = std::fs::File::create(path).map_err(|err| err.to_string())?;
    let writer = std::io::BufWriter::new(file);
    let mut encoder = png::Encoder::new(writer, width as u32, height as u32);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(|err| err.to_string())?;
    let mut data = Vec::with_capacity(width * height * 4);
    for pixel in buffer {
        data.push(pixel.r());
        data.push(pixel.g());
        data.push(pixel.b());
        data.push(255);
    }
    writer
        .write_image_data(&data)
        .map_err(|err| err.to_string())?;
    Ok(())
}
