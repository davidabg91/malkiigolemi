ALTER TABLE `order_items` ADD `fb_post_id` integer REFERENCES fb_posts(id) ON DELETE SET NULL;
