const ObjectId = require('mongodb').ObjectID;
const badwordsList = require('badwords-list');
const stripHtml = require('string-strip-html');

const createReview = async (req) => {
    const db = req.app.db;

    // Validate the product before converting to an ObjectId
    if(!req.body || !ObjectId.isValid(req.body.product)){
        return {
            error: 'Please supply a valid product'
        };
    }

    // Validate the customer session before converting to an ObjectId
    if(!req.session || !ObjectId.isValid(req.session.customerId)){
        return {
            error: 'You need to be logged in to create a review'
        };
    }

    // Sanitize the review text inputs
    const title = stripHtml(String(req.body.title || ''));
    const description = stripHtml(String(req.body.description || ''));

    // Validate the review text inputs
    if(!title || !description){
        return {
            error: 'Please supply a review title and description'
        };
    }

    // Validate the rating is a number within range
    const rating = parseInt(req.body.rating);
    if(isNaN(rating) || rating < 0 || rating > 5){
        return {
            error: 'Please supply a valid rating'
        };
    }

    // Check if user has made an existing review
    const existingReview = await db.reviews.countDocuments({
        product: ObjectId(req.body.product),
        customer: ObjectId(req.session.customerId)
    });
    if(existingReview){
        return {
            error: 'Review already submitted'
        };
    }

    // Check for bad words in review
    const badWordTitle = badwordsList.array.some(r => title.split(' ').indexOf(r) >= 0);
    const badWordDescription = badwordsList.array.some(r => description.split(' ').indexOf(r) >= 0);
    if(badWordTitle || badWordDescription){
        return {
            error: 'Review was declined. Please check inputs'
        };
    }

    // Create new review
    const review = {
        product: ObjectId(req.body.product),
        title,
        description,
        rating,
        customer: ObjectId(req.session.customerId),
        date: new Date()
    };

    try{
        const newReview = await db.reviews.insertOne(review);
        return newReview;
    }catch(ex){
        console.log('Create review', ex);
        return {
            error: 'Unable to create review'
        };
    }
};

const getRatingHtml = (rating) => {
    let ratingHtml = '<div class="ratingWrapper"><i data-feather="star" class="rating-fill"></i><i data-feather="star"></i><i data-feather="star"></i><i data-feather="star"></i><i data-feather="star"></i></div>';
    switch(rating){
        case 1:
            ratingHtml = '<div class="ratingWrapper"><i data-feather="star" class="rating-fill"></i><i data-feather="star"></i><i data-feather="star"></i><i data-feather="star"></i><i data-feather="star"></i></div>';
            break;
        case 2:
            ratingHtml = '<div class="ratingWrapper"><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star"></i><i data-feather="star"></i><i data-feather="star"></i></div>';
            break;
        case 3:
            ratingHtml = '<div class="ratingWrapper"><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star"></i><i data-feather="star"></i></div>';
            break;
        case 4:
            ratingHtml = '<div class="ratingWrapper"><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star"></i></div>';
            break;
        case 5:
            ratingHtml = '<div class="ratingWrapper"><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i><i data-feather="star" class="rating-fill"></i></div>';
            break;
        default:
            ratingHtml = '<div class="ratingWrapper"><i data-feather="star"></i><i data-feather="star"></i><i data-feather="star"></i><i data-feather="star"></i><i data-feather="star"></i></div>';
    }
    return ratingHtml;
};

module.exports = {
    createReview,
    getRatingHtml
};
