/** A page written for this project so visitors can try the own-page flow without a file at hand. */
export const samplePage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Riverside Photo Club</title>
<style>
body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #2b2140; background: #f7f3ff; }
header { background: #2b2140; color: #fff; padding: 16px 24px; }
main { max-width: 640px; margin: 0 auto; padding: 24px; }
.sheet { background: #fff; border: 1px solid #cfc4e6; border-radius: 12px; padding: 20px; }
label { display: block; font-weight: 600; margin-bottom: 4px; }
input[type=text] { font: inherit; width: 100%; box-sizing: border-box; padding: 8px 12px; border: 1px solid #766a8f; border-radius: 8px; }
.add { margin: 16px 0; padding: 20px; border: 2px dashed #5b3fa6; border-radius: 10px; text-align: center; cursor: pointer; }
.sizes span { display: inline-block; padding: 8px 16px; margin: 0 8px 12px 0; border: 1px solid #766a8f; border-radius: 999px; cursor: pointer; }
.sizes .on { background: #e4daf9; }
button { font: inherit; padding: 10px 18px; border: 0; border-radius: 8px; background: #5b3fa6; color: #fff; }
</style>
</head>
<body>
<header><strong>Riverside Photo Club</strong></header>
<main>
  <h1>Send a photo for the winter wall</h1>
  <img id="poster" width="240" height="120" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='120'%3E%3Crect width='240' height='120' rx='10' fill='%23cfe3f5'/%3E%3Ccircle cx='186' cy='30' r='14' fill='%23fff6cf'/%3E%3Cpath d='M0 92 60 44l38 32 34-26 108 60v10H0z' fill='%235b7f9e'/%3E%3Cpath d='m60 44 18 15-12 5-10-3-10 6zM132 50l14 9-12 5-14-4z' fill='%23fff'/%3E%3Cpath d='M0 104q60-16 120 0t120 0v16H0z' fill='%23eef5fb'/%3E%3C/svg%3E">
  <div class="sheet">
    <label for="title">Photo title</label>
    <input type="text" id="title" name="title">
    <div class="add" id="add">Add your photo</div>
    <input type="file" id="photo" accept="image/*" hidden aria-label="Photo file">
    <p id="chosen" role="status">No photo yet.</p>
    <div class="sizes"><span id="small">Small print</span><span id="large">Large print</span></div>
    <button type="button" id="save">Send photo</button>
    <button type="button" id="share">Share</button>
    <p id="message" role="status"></p>
  </div>
</main>
<script>
const photo = document.getElementById('photo');
document.getElementById('add').addEventListener('click', () => photo.click());
photo.addEventListener('change', () => {
  document.getElementById('chosen').textContent = photo.files.length ? photo.files[0].name + ' is ready.' : 'No photo yet.';
});
for (const size of ['small', 'large']) {
  document.getElementById(size).onclick = (event) => {
    document.getElementById('small').className = '';
    document.getElementById('large').className = '';
    event.currentTarget.className = 'on';
  };
}
document.getElementById('save').addEventListener('click', () => {
  document.getElementById('message').textContent = photo.files.length ? 'Thank you. Your photo is on its way.' : 'Add a photo first.';
});
</script>
</body>
</html>
`
